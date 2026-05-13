import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, useMap } from "react-leaflet";
import L, { LatLngBoundsExpression, LatLngExpression } from "leaflet";
import { Locate, Loader2, Info } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Address = {
  street_number?: string;
  street_name?: string;
  city?: string;
  state?: string;
  zip?: string;
};

type Location = {
  _id: string;
  name?: string;
  address?: Address;
  geocode?: { lat: number; lng: number };
  hours?: string[];
};

type Kind = "atm" | "branch";
type FilterValue = "all" | "atms" | "branches";

const NYC: LatLngExpression = [40.7128, -74.006];

const formatAddress = (a?: Address) => {
  if (!a) return "Address unavailable";
  const line1 = [a.street_number, a.street_name].filter(Boolean).join(" ");
  const line2 = [a.city, a.state, a.zip].filter(Boolean).join(", ");
  return [line1, line2].filter(Boolean).join(", ");
};

const formatHours = (h?: string[]) => {
  if (!h || h.length === 0) return "Hours not listed";
  return h.join(" · ");
};

const makeIcon = (kind: Kind) => {
  const color = kind === "atm" ? "hsl(174, 65%, 35%)" : "hsl(165, 75%, 22%)";
  const glyph =
    kind === "atm"
      ? `<text x="14" y="19" text-anchor="middle" font-size="14" font-weight="700" fill="white" font-family="system-ui,sans-serif">$</text>`
      : `<path d="M8 20V12l6-4 6 4v8h-4v-5h-4v5z" fill="white"/>`;
  const html = `
    <div style="filter: drop-shadow(0 2px 4px rgba(0,0,0,.35));">
      <svg width="28" height="36" viewBox="0 0 28 36" xmlns="http://www.w3.org/2000/svg">
        <path d="M14 0C6.27 0 0 6.27 0 14c0 9.5 14 22 14 22s14-12.5 14-22C28 6.27 21.73 0 14 0z" fill="${color}"/>
        ${glyph}
      </svg>
    </div>`;
  return L.divIcon({
    html,
    className: "nessie-marker",
    iconSize: [28, 36],
    iconAnchor: [14, 36],
    popupAnchor: [0, -32],
  });
};

const userIcon = L.divIcon({
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:hsl(210 100% 55%);border:3px solid white;box-shadow:0 0 0 2px hsl(210 100% 55% / .35),0 2px 6px rgba(0,0,0,.3);"></div>`,
  className: "nessie-user-marker",
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const atmIcon = makeIcon("atm");
const branchIcon = makeIcon("branch");

function MapController({
  center,
  zoom,
  fitBounds,
  recenterTick,
}: {
  center: LatLngExpression | null;
  zoom?: number;
  fitBounds: LatLngBoundsExpression | null;
  recenterTick?: number;
}) {
  const map = useMap();
  useEffect(() => {
    // Invalidate once on mount after layout settles
    const timers = [0, 200].map((d) => setTimeout(() => map.invalidateSize(), d));
    return () => timers.forEach(clearTimeout);
  }, [map]);
  useEffect(() => {
    if (fitBounds) {
      map.fitBounds(fitBounds, { padding: [40, 40] });
    } else if (center) {
      map.setView(center, zoom ?? 13);
    }
  }, [map, center, zoom, fitBounds, recenterTick]);
  return null;
}

const Index = () => {
  const [atms, setAtms] = useState<Location[]>([]);
  const [branches, setBranches] = useState<Location[]>([]);
  const [filter, setFilter] = useState<FilterValue>("all");
  const [loading, setLoading] = useState(true);
  const [userPos, setUserPos] = useState<LatLngExpression | null>(null);
  const [center, setCenter] = useState<LatLngExpression>(NYC);
  const [recenterTick, setRecenterTick] = useState(0);
  const mapRef = useRef<L.Map | null>(null);

  // Fetch data via edge proxy
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [atmRes, branchRes] = await Promise.all([
          supabase.functions.invoke("nessie-proxy", { body: { resource: "atms" } }),
          supabase.functions.invoke("nessie-proxy", { body: { resource: "branches" } }),
        ]);
        if (cancelled) return;
        if (atmRes.error) throw atmRes.error;
        if (branchRes.error) throw branchRes.error;
        // Nessie sometimes wraps the array in { data, paging }
        const unwrap = (raw: unknown): Location[] => {
          if (Array.isArray(raw)) return raw as Location[];
          if (raw && typeof raw === "object" && Array.isArray((raw as { data?: unknown }).data)) {
            return (raw as { data: Location[] }).data;
          }
          return [];
        };
        const atmData = unwrap(atmRes.data);
        const branchData = unwrap(branchRes.data);
        setAtms(atmData.filter((a) => a.geocode));
        setBranches(branchData.filter((b) => b.geocode));
      } catch (err) {
        console.error(err);
        toast.error("Couldn't load Capital One locations.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Geolocation
  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p: LatLngExpression = [pos.coords.latitude, pos.coords.longitude];
        setUserPos(p);
        setCenter(p);
        setRecenterTick((t) => t + 1);
      },
      () => {
        // Denied or error — keep NYC default
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, []);

  const visibleAtms = filter === "branches" ? [] : atms;
  const visibleBranches = filter === "atms" ? [] : branches;

  const isEmpty = !loading && visibleAtms.length === 0 && visibleBranches.length === 0;

  const fitBounds: LatLngBoundsExpression | null = useMemo(() => {
    if (!isEmpty) return null;
    const all = [...atms, ...branches]
      .map((l) => l.geocode && [l.geocode.lat, l.geocode.lng])
      .filter(Boolean) as [number, number][];
    if (all.length === 0) return null;
    return L.latLngBounds(all);
  }, [isEmpty, atms, branches]);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation not supported by your browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p: LatLngExpression = [pos.coords.latitude, pos.coords.longitude];
        setUserPos(p);
        setCenter(p);
        setRecenterTick((t) => t + 1);
        mapRef.current?.setView(p, 14);
      },
      () => toast.error("Couldn't access your location."),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const filterOptions: { value: FilterValue; label: string }[] = [
    { value: "all", label: "All" },
    { value: "atms", label: "ATMs" },
    { value: "branches", label: "Branches" },
  ];

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-background">
      {/* Top filter bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-[1000] flex justify-center px-3 pt-3 sm:pt-5">
        <div className="pointer-events-auto w-full max-w-2xl">
          <div
            className="flex flex-col gap-2 rounded-2xl bg-card/95 px-3 py-2.5 backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:px-4"
            style={{ boxShadow: "var(--shadow-soft)" }}
          >
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold">
                C1
              </div>
              <div className="flex flex-col leading-tight">
                <h1 className="text-sm font-semibold text-foreground">ATM Finder</h1>
                <p className="text-xs text-muted-foreground">
                  {loading ? (
                    <span className="inline-flex items-center gap-1">
                      <Loader2 className="h-3 w-3 animate-spin" /> Loading…
                    </span>
                  ) : (
                    <>
                      {atms.length} ATMs · {branches.length} Branches
                    </>
                  )}
                </p>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="Filter locations"
              className="inline-flex items-center rounded-full bg-muted p-1 text-sm"
            >
              {filterOptions.map((opt) => {
                const active = filter === opt.value;
                return (
                  <button
                    key={opt.value}
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(opt.value)}
                    className={cn(
                      "rounded-full px-3 py-1.5 font-medium transition-colors",
                      active
                        ? "bg-primary text-primary-foreground shadow"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isEmpty && (
            <div
              className="mt-2 flex items-start gap-2 rounded-xl bg-card/95 px-3 py-2 text-xs text-muted-foreground backdrop-blur"
              style={{ boxShadow: "var(--shadow-soft)" }}
              role="status"
            >
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span>No locations found in this area — showing all available locations</span>
            </div>
          )}
        </div>
      </header>

      {/* Map */}
      <MapContainer
        center={center}
        zoom={13}
        minZoom={3}
        maxZoom={18}
        worldCopyJump
        scrollWheelZoom
        zoomControl={false}
        ref={mapRef as React.MutableRefObject<L.Map | null>}
        style={{ height: "100%", width: "100%" }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          noWrap={false}
        />

        <MapController
          center={center}
          zoom={13}
          fitBounds={fitBounds}
          recenterTick={recenterTick}
        />

        {userPos && <Marker position={userPos} icon={userIcon} />}

        {visibleAtms.map((a) => (
          <Marker
            key={`atm-${a._id}`}
            position={[a.geocode!.lat, a.geocode!.lng]}
            icon={atmIcon}
          >
            <Popup>
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                    ATM
                  </span>
                </div>
                <p className="text-sm font-semibold text-foreground">
                  {a.name || "Capital One ATM"}
                </p>
                <p className="text-xs text-muted-foreground">{formatAddress(a.address)}</p>
                <p className="text-xs text-muted-foreground">{formatHours(a.hours)}</p>
              </div>
            </Popup>
          </Marker>
        ))}

        {visibleBranches.map((b) => (
          <Marker
            key={`branch-${b._id}`}
            position={[b.geocode!.lat, b.geocode!.lng]}
            icon={branchIcon}
          >
            <Popup>
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-foreground">
                    Branch
                  </span>
                </div>
                <p className="text-sm font-semibold text-foreground">
                  {b.name || "Capital One Branch"}
                </p>
                <p className="text-xs text-muted-foreground">{formatAddress(b.address)}</p>
                <p className="text-xs text-muted-foreground">{formatHours(b.hours)}</p>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      {/* Locate me button */}
      <button
        onClick={handleLocateMe}
        aria-label="Center map on my location"
        className="absolute bottom-6 right-4 z-[1000] flex h-12 w-12 items-center justify-center rounded-full bg-card text-primary transition-transform hover:scale-105 active:scale-95"
        style={{ boxShadow: "var(--shadow-elevated)" }}
      >
        <Locate className="h-5 w-5" />
      </button>
    </div>
  );
};

export default Index;
