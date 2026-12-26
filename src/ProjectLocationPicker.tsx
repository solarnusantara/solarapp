import { useEffect, useRef, useState } from "react";
import { MapPin, Search, Crosshair } from "lucide-react";

type LocationValue = {
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
};

type Props = {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  lang: "id" | "en";
  /** Fills its container: the map edge to edge with the search box on top, and no address field of its own. */
  frame?: boolean;
  /** Outlines drawn over the satellite picture, and extra pins. Clicks pass through to the map. */
  shapes?: Array<{ id: string; path: Array<{ lat: number; lng: number }>; color: string }>;
  pins?: Array<{ id: string; lat: number; lng: number; title: string }>;
  note?: string;
};

type SearchHit = {
  display_name: string;
  lat: string;
  lon: string;
  address?: {
    city?: string;
    town?: string;
    county?: string;
    state?: string;
    municipality?: string;
  };
};

function loadGoogleMaps(apiKey: string): Promise<any> {
  const win = window as any;
  if (win.google?.maps?.Map) return Promise.resolve(win.google.maps);
  if (win.__sonusGmapsPromise) return win.__sonusGmapsPromise;
  win.__sonusGmapsPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src*="maps.googleapis.com/maps/api/js"]');
    if (existing) {
      const check = setInterval(() => {
        if (win.google?.maps?.Map) {
          clearInterval(check);
          resolve(win.google.maps);
        }
      }, 150);
      setTimeout(() => {
        clearInterval(check);
        if (win.google?.maps?.Map) resolve(win.google.maps);
        else reject(new Error("Google Maps timeout"));
      }, 10000);
      return;
    }
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (win.google?.maps?.Map) resolve(win.google.maps);
      else reject(new Error("Google Maps failed to initialize"));
    };
    script.onerror = () => reject(new Error("Failed to load Google Maps script"));
    document.head.appendChild(script);
  });
  return win.__sonusGmapsPromise;
}

export default function ProjectLocationPicker({ value, onChange, lang, frame = false, shapes, pins, note }: Props) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const geocoderRef = useRef<any>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [statusMsg, setStatusMsg] = useState<string>("");
  const [mapReady, setMapReady] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  /** Text put in the box by choosing a result; searching for it again would reopen the list. */
  const pickedRef = useRef("");

  const placeMarker = (lat: number, lng: number, panAndZoom = false) => {
    const win = window as any;
    const gmaps = win.google?.maps;
    const map = mapRef.current;
    if (!gmaps || !map) return;

    if (panAndZoom) {
      map.setCenter({ lat, lng });
      map.setZoom(19);
    }

    if (!markerRef.current) {
      markerRef.current = new gmaps.Marker({
        position: { lat, lng },
        map,
        draggable: true,
        title: lang === "id" ? "Titik Tengah Atap" : "Rooftop Center Point",
      });
      markerRef.current.addListener("dragend", (ev: any) => {
        if (ev.latLng) reverseGeocode(ev.latLng.lat(), ev.latLng.lng());
      });
    } else {
      markerRef.current.setPosition({ lat, lng });
    }
  };

  const reverseGeocodeNominatim = async (lat: number, lng: number) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=id`
      );
      if (res.ok) {
        const data = await res.json();
        const addr = data?.display_name || `${lat}, ${lng}`;
        const a = data?.address || {};
        const city = a.city || a.county || a.town || a.municipality || a.state || "";
        onChangeRef.current({ address: addr, city, lat, lng });
        setStatusMsg("");
        return;
      }
    } catch {
      // fall through
    }
    onChangeRef.current({ address: `${lat}, ${lng}`, city: "", lat, lng });
    setStatusMsg("");
  };

  const reverseGeocode = (lat: number, lng: number) => {
    const roundedLat = Math.round(lat * 1e6) / 1e6;
    const roundedLng = Math.round(lng * 1e6) / 1e6;
    setStatusMsg(lang === "id" ? "Menyinkronkan alamat..." : "Syncing address...");

    if (geocoderRef.current) {
      geocoderRef.current.geocode(
        { location: { lat: roundedLat, lng: roundedLng } },
        (results: any[], status: string) => {
          if (status === "OK" && results && results[0]) {
            const formatted = results[0].formatted_address || "";
            const comps: any[] = results[0].address_components || [];
            const cityComp =
              comps.find((c) => c.types?.includes("administrative_area_level_2")) ||
              comps.find((c) => c.types?.includes("locality")) ||
              comps.find((c) => c.types?.includes("administrative_area_level_1"));
            onChangeRef.current({
              address: formatted,
              city: cityComp?.long_name || "",
              lat: roundedLat,
              lng: roundedLng,
            });
            setStatusMsg("");
          } else {
            reverseGeocodeNominatim(roundedLat, roundedLng);
          }
        }
      );
    } else {
      reverseGeocodeNominatim(roundedLat, roundedLng);
    }
  };

  // Parse direct decimal ("-3.44471, 114.74466") or DMS ("3°26'40.94\"S 114°44'40.76\"E") coordinates
  const parseCoordinatesQuery = (raw: string): { lat: number; lng: number } | null => {
    const s = raw.trim();
    // 1. Decimal lat, lng
    const dec = s.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (dec) {
      const lat = parseFloat(dec[1]);
      const lng = parseFloat(dec[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
    // 2. DMS: e.g. 3°26'40.94"S 114°44'40.76"E
    const dms = s.match(
      /(\d{1,2})\s*[°d]\s*(\d{1,2})\s*['’′m]\s*(\d{1,2}(?:\.\d+)?)\s*["”″s]?\s*([NSns])\s*[,;\s]+\s*(\d{1,3})\s*[°d]\s*(\d{1,2})\s*['’′m]\s*(\d{1,2}(?:\.\d+)?)\s*["”″s]?\s*([EWew])/
    );
    if (dms) {
      let lat = parseFloat(dms[1]) + parseFloat(dms[2]) / 60 + parseFloat(dms[3]) / 3600;
      if (dms[4].toUpperCase() === "S") lat = -lat;
      let lng = parseFloat(dms[5]) + parseFloat(dms[6]) / 60 + parseFloat(dms[7]) / 3600;
      if (dms[8].toUpperCase() === "W") lng = -lng;
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
    return null;
  };

  // Debounced search: Direct Coordinates -> OpenStreetMap Nominatim -> Google Geocoder fallback
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3 || q === pickedRef.current) {
      setHits([]);
      return;
    }
    const parsedCoords = parseCoordinatesQuery(q);
    if (parsedCoords) {
      setHits([
        {
          display_name: `Koordinat (${parsedCoords.lat.toFixed(5)}, ${parsedCoords.lng.toFixed(5)}), pakai titik ini`,
          lat: String(parsedCoords.lat),
          lon: String(parsedCoords.lng),
        },
      ]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&countrycodes=id&limit=5&q=${encodeURIComponent(q)}`
        );
        let list: SearchHit[] = [];
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) list = data;
        }
        if (list.length > 0) {
          setHits(list);
        } else if (geocoderRef.current) {
          // Fallback to Google Geocoder when Nominatim has no matching POI
          geocoderRef.current.geocode(
            { address: q, componentRestrictions: { country: "ID" } },
            (results: any[], status: string) => {
              if (status === "OK" && Array.isArray(results) && results.length > 0) {
                setHits(
                  results.slice(0, 5).map((r) => ({
                    display_name: r.formatted_address,
                    lat: String(r.geometry.location.lat()),
                    lon: String(r.geometry.location.lng()),
                  }))
                );
              } else {
                setHits([]);
              }
              setSearching(false);
            }
          );
          return;
        } else {
          setHits([]);
        }
      } catch {
        setHits([]);
      } finally {
        setSearching(false);
      }
    }, 380);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let cancelled = false;
    const apiKey = (window as any).GOOGLE_MAPS_API_KEY || "";
    if (!apiKey || !mapElRef.current) return;

    loadGoogleMaps(apiKey)
      .then((gmaps) => {
        if (cancelled || !mapElRef.current) return;
        const initLat = value.lat ?? -6.2088;
        const initLng = value.lng ?? 106.8456;
        const initZoom = value.lat !== null && value.lng !== null ? 19 : 11;

        const map = new gmaps.Map(mapElRef.current, {
          center: { lat: initLat, lng: initLng },
          zoom: initZoom,
          mapTypeId: "hybrid",
          tilt: 0,
          streetViewControl: false,
          fullscreenControl: false,
          mapTypeControl: false,
        });
        mapRef.current = map;
        geocoderRef.current = new gmaps.Geocoder();

        if (value.lat !== null && value.lng !== null) {
          placeMarker(value.lat, value.lng, false);
        }

        map.addListener("click", (ev: any) => {
          if (!ev.latLng) return;
          const lat = ev.latLng.lat();
          const lng = ev.latLng.lng();
          placeMarker(lat, lng, false);
          reverseGeocode(lat, lng);
        });

        setMapReady(true);
      })
      .catch((err) => {
        console.warn("ProjectLocationPicker maps load failed:", err);
        setStatusMsg(lang === "id" ? "Google Maps tidak dapat dimuat." : "Google Maps unavailable.");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const gmaps = (window as any).google?.maps, map = mapRef.current;
    if (!mapReady || !gmaps || !map) return;
    const drawn = [
      ...(shapes ?? []).map((s) => new gmaps.Polygon({ map, paths: s.path, strokeColor: "#b8f36b", strokeWeight: 1.5, fillColor: "#b8f36b", fillOpacity: 0.16, clickable: false })),
      ...(pins ?? []).map((p) => new gmaps.Marker({ map, position: { lat: p.lat, lng: p.lng }, title: p.title, clickable: false, icon: { path: gmaps.SymbolPath?.CIRCLE ?? 0, scale: 6, fillColor: "#5b9bd5", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 } })),
    ];
    return () => drawn.forEach((d) => d.setMap(null));
  }, [mapReady, shapes, pins]);

  // Another place can come from outside the map: a cancelled choice, or somebody else's edit.
  useEffect(() => {
    if (!frame || !mapReady || value.lat === null || value.lng === null) return;
    const at = markerRef.current?.getPosition?.();
    if (at && Math.abs(at.lat() - value.lat) < 1e-6 && Math.abs(at.lng() - value.lng) < 1e-6) return;
    placeMarker(value.lat, value.lng, true);
  }, [frame, mapReady, value.lat, value.lng]);

  const selectHit = (hit: SearchHit) => {
    const lat = Math.round(Number(hit.lat) * 1e6) / 1e6;
    const lng = Math.round(Number(hit.lon) * 1e6) / 1e6;
    if (parseCoordinatesQuery(query)) {
      // Typed coordinates have no address yet; look it up as for a click on the map.
      setHits([]);
      pickedRef.current = `${lat}, ${lng}`;
      setQuery(pickedRef.current);
      placeMarker(lat, lng, true);
      reverseGeocode(lat, lng);
      return;
    }
    const a = hit.address || {};
    const city = a.city || a.county || a.town || a.municipality || a.state || "";
    setHits([]);
    pickedRef.current = hit.display_name.trim();
    setQuery(hit.display_name);
    placeMarker(lat, lng, true);
    onChangeRef.current({
      address: hit.display_name,
      city,
      lat,
      lng,
    });
  };

  /** Enter takes the first place found; inside a form it must never send the form. */
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (hits[0] && !searching) selectHit(hits[0]);
  };

  if (frame) return (
    <div className="s2-map-in">
      <div className="s2-map-canvas" ref={mapElRef} />
      <div className="s2-map-search">
        <Search size={14} aria-hidden="true" />
        <input type="text" value={query} aria-label="Cari lokasi" placeholder="Cari alamat, gedung, atau koordinat" onChange={(e) => setQuery(e.target.value)} onKeyDown={onEnter} />
        {(hits.length > 0 || searching) && (
          <div>{searching && <p>Mencari lokasi...</p>}{hits.map((h, i) => <button key={`${h.lat}-${h.lon}-${i}`} type="button" onClick={() => selectHit(h)}><MapPin size={14} aria-hidden="true" /><span>{h.display_name}</span></button>)}</div>
        )}
      </div>
      {note && mapReady && <p className="s2-map-label">{note}</p>}
      {(statusMsg || !mapReady) && <p className="s2-map-note" role="status">{statusMsg || ((window as any).GOOGLE_MAPS_API_KEY ? "Memuat citra satelit..." : "Peta tidak tersedia. Cari alamat atau koordinat di atas.")}</p>}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12, color: "#cbd5e1" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
          <MapPin size={14} color="#b8f36b" />
          {lang === "id" ? "Lokasi Proyek — Klik 1 Titik Tengah Atap (Google Maps)" : "Project Location — Click Rooftop Center Point"}
        </span>
        {value.lat !== null && value.lng !== null && (
          <span style={{ fontSize: 11, color: "#b8f36b", fontFamily: "monospace" }}>
            <Crosshair size={11} style={{ display: "inline", marginRight: 4 }} />
            {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
          </span>
        )}
      </div>

      <div style={{ position: "relative" }}>
        <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#7d897f", pointerEvents: "none" }} />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onEnter}
          placeholder={lang === "id" ? "Cari nama kawasan, pabrik, gedung, atau alamat..." : "Search building, factory, or address..."}
          style={{
            width: "100%",
            paddingLeft: 32,
            paddingRight: 10,
            height: 36,
            fontSize: 13,
            background: "#0c100f",
            border: "1px solid #29352d",
            borderRadius: 8,
            color: "#f1f5ec",
            boxSizing: "border-box",
          }}
        />
        {(hits.length > 0 || searching) && (
          <div
            style={{
              position: "absolute",
              top: 40,
              left: 0,
              right: 0,
              zIndex: 50,
              background: "#141a17",
              border: "1px solid #29352d",
              borderRadius: 8,
              boxShadow: "0 10px 28px rgba(0,0,0,0.55)",
              overflow: "hidden",
            }}
          >
            {searching && (
              <div style={{ padding: "8px 12px", fontSize: 12, color: "#94a3b8" }}>
                {lang === "id" ? "Mencari lokasi..." : "Searching..."}
              </div>
            )}
            {hits.map((h, i) => (
              <button
                key={`${h.lat}-${h.lon}-${i}`}
                type="button"
                onClick={() => selectHit(h)}
                style={{
                  width: "100%",
                  textAlign: "left",
                  padding: "8px 12px",
                  background: "transparent",
                  border: "none",
                  borderBottom: i < hits.length - 1 ? "1px solid #1f2a23" : "none",
                  color: "#e8eee9",
                  fontSize: 12,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8,
                }}
              >
                <MapPin size={13} color="#b8f36b" style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{h.display_name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div
        ref={mapElRef}
        style={{
          width: "100%",
          height: 220,
          borderRadius: 10,
          border: "1px solid #29352d",
          background: "#0c100f",
          overflow: "hidden",
        }}
      />

      {statusMsg && <div style={{ fontSize: 11, color: "#fbbf24" }}>{statusMsg}</div>}
      {!mapReady && !statusMsg && (
        <div style={{ fontSize: 11, color: "#7d897f" }}>
          {lang === "id" ? "Memuat citra satelit Google Maps..." : "Loading Google Maps satellite..."}
        </div>
      )}

      <input
        type="text"
        value={value.address}
        onChange={(e) => onChange({ ...value, address: e.target.value })}
        placeholder={lang === "id" ? "Alamat lengkap (otomatis terisi saat klik pin di peta)" : "Full address (auto-filled when clicking map pin)"}
        style={{
          width: "100%",
          height: 36,
          padding: "0 10px",
          fontSize: 12,
          background: "#0c100f",
          border: "1px solid #29352d",
          borderRadius: 8,
          color: "#e2e8f0",
          boxSizing: "border-box",
        }}
      />
    </div>
  );
}
