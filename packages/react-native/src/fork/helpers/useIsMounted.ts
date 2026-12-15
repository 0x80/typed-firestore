import { useEffect, useRef } from "react";

export const useIsMounted = () => {
  const isMounted = useRef(true);
  useEffect(() => {
    /** Effects run again after cleanup on Fast Refresh and in StrictMode */
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);
  return isMounted;
};
