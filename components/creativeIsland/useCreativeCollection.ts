import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { collectionKey, createCollectionRepository, emptyCollection, type CreativeCollection } from "../../features/creativeIsland/collection";

export default function useCreativeCollection(owner: string | null, standalone: boolean) {
  const repository = useMemo(() => createCollectionRepository(AsyncStorage, collectionKey(owner, standalone)), [owner, standalone]);
  const [state, setState] = useState({ repository, data: emptyCollection(), ready: false, error: "" });
  const active = useRef<typeof repository | null>(repository);
  active.current = repository;
  const accept = useCallback((data: CreativeCollection) => { if (active.current === repository) setState({ repository, data, ready: true, error: "" }); return data; }, [repository]);
  const retry = useCallback(async () => {
    try { await repository.load().then(accept); }
    catch (error) { if (active.current === repository) setState({ repository, data: emptyCollection(), ready: false, error: error instanceof Error ? error.message : "The saved preview could not be opened. Try again." }); }
  }, [repository, accept]);
  useEffect(() => { active.current = repository; void retry(); return () => { if (active.current === repository) active.current = null; }; }, [retry, repository]);
  const update = useCallback((change: (data: CreativeCollection) => CreativeCollection) => repository.update(change).then(accept), [repository, accept]);
  const reset = useCallback(() => repository.reset().then(accept), [repository, accept]);
  const valid = state.repository === repository;
  return { data: valid ? state.data : emptyCollection(), ready: valid && state.ready, error: valid ? state.error : "", update, reset, retry };
}
