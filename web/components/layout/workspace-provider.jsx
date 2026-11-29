"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter, usePathname } from "next/navigation";
import { api } from "../../lib/client";
const Context = createContext(null);
export function WorkspaceProvider({ children }) {
  const router = useRouter(),
    pathname = usePathname();
  const [user, setUser] = useState(null),
    [data, setData] = useState(null),
    [error, setError] = useState(""),
    [live, setLive] = useState("connecting"),
    [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []),
    pending = useRef(false);
  useEffect(() => {
    let cancelled = false;
    api("auth/session")
      .then((u) => {
        if (!cancelled) setUser(u);
      })
      .catch((e) => {
        if (e.status === 401)
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        else setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    api("workspace")
      .then((w) => {
        if (!cancelled) {
          setData(w);
          setError("");
        }
      })
      .catch((e) => {
        if (!cancelled) {
          if (e.status === 401) router.replace("/login");
          else setError(e.message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, version, router]);
  useEffect(() => {
    if (!user) return;
    const key = `invoice-event-${user.id}`;
    let seen = BigInt(sessionStorage.getItem(key) || "0"),
      timer;
    const source = new EventSource(`/api/events?after=${seen}`);
    source.onopen = () => setLive("connected");
    source.onerror = () => setLive("reconnecting");
    source.addEventListener("update", (e) => {
      const next = BigInt(e.lastEventId);
      if (next <= seen) return;
      seen = next;
      sessionStorage.setItem(key, next.toString());
      clearTimeout(timer);
      timer = setTimeout(refresh, 100);
    });
    return () => {
      clearTimeout(timer);
      source.close();
    };
  }, [user?.id, refresh]);
  return (
    <Context.Provider
      value={{ user, setUser, data, error, live, version, refresh }}
    >
      {children}
    </Context.Provider>
  );
}
export function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw Error("Workspace provider missing");
  return value;
}
