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
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places`;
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

export default function ProjectLocationPicker({ value, onChange, lang }: Props) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const searchElRef = useRef<HTMLInputElement | null>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const geocoderRef = useRef<any>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [statusMsg, setStatusMsg] = useState<string>("");
  const [mapReady, setMapReady] = useState(false);

  const reverseGeocode = (lat: number, lng: number) => {
    const roundedLat = Math.round(lat * 1e6) / 1e6;
    const roundedLng = Math.round(lng * 1e6) / 1e6;

    if (!geocoderRef.current) {
      onChangeRef.current({
        address: value.address || `${roundedLat}, ${roundedLng}`,
        city: value.city || "",
        lat: roundedLat,
        lng: roundedLng,
      });
      return;
    }

    setStatusMsg(lang === "id" ? "Menyinkronkan alamat..." : "Syncing address...");
    geocoderRef.current.geocode({ location: { lat: roundedLat, lng: roundedLng } }, (results: any[], status: string) => {
      if (status === "OK" && results && results[0]) {
        const formatted = results[0].formatted_address || "";
        const comps: any[] = results[0].address_components || [];
        const cityComp =
          comps.find((c) => c.types?.includes("administrative_area_level_2")) ||
          comps.find((c) => c.types?.includes("locality")) ||
          comps.find((c) => c.types?.includes("administrative_area_level_1"));
        const city = cityComp?.long_name || "";
        onChangeRef.current({
          address: formatted,
          city,
          lat: roundedLat,
          lng: roundedLng,
        });
        setStatusMsg("");
      } else {
        onChangeRef.current({
          address: `${roundedLat}, ${roundedLng}`,
          city: "",
          lat: roundedLat,
          lng: roundedLng,
        });
        setStatusMsg("");
      }
    });
  };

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

        const placeMarker = (lat: number, lng: number) => {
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

        if (value.lat !== null && value.lng !== null) {
          placeMarker(value.lat, value.lng);
        }

        map.addListener("click", (ev: any) => {
          if (!ev.latLng) return;
          const lat = ev.latLng.lat();
          const lng = ev.latLng.lng();
          placeMarker(lat, lng);
          reverseGeocode(lat, lng);
        });

        if (searchElRef.current && gmaps.places?.Autocomplete) {
          const ac = new gmaps.places.Autocomplete(searchElRef.current, {
            fields: ["geometry", "formatted_address", "address_components", "name"],
            componentRestrictions: { country: "id" },
          });
          ac.addListener("place_changed", () => {
            const place = ac.getPlace();
            const loc = place?.geometry?.location;
            if (!loc) return;
            const lat = Math.round(loc.lat() * 1e6) / 1e6;
            const lng = Math.round(loc.lng() * 1e6) / 1e6;
            map.setCenter({ lat, lng });
            map.setZoom(19);
            placeMarker(lat, lng);
            const comps: any[] = place.address_components || [];
            const cityComp =
              comps.find((c) => c.types?.includes("administrative_area_level_2")) ||
              comps.find((c) => c.types?.includes("locality")) ||
              comps.find((c) => c.types?.includes("administrative_area_level_1"));
            onChangeRef.current({
              address: place.formatted_address || place.name || `${lat}, ${lng}`,
              city: cityComp?.long_name || "",
              lat,
              lng,
            });
          });
        }

        setMapReady(true);
      })
      .catch((err) => {
        console.warn("ProjectLocationPicker maps load failed:", err);
        setStatusMsg(lang === "id" ? "Google Maps tidak dapat dimuat. Isi koordinat manual." : "Google Maps unavailable.");
      });

    return () => {
      cancelled = true;
    };
  }, []);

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
          ref={searchElRef}
          type="text"
          placeholder={lang === "id" ? "Cari nama pabrik, gedung, atau alamat di Google Maps..." : "Search building, factory, or address..."}
          style={{
            width: "100%",
            paddingLeft: 32,
            height: 36,
            fontSize: 13,
            background: "#0c100f",
            border: "1px solid #29352d",
            borderRadius: 8,
            color: "#f1f5ec",
            boxSizing: "border-box",
          }}
        />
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
