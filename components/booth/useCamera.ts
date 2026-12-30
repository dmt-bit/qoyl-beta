"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { captureFrame } from "@/lib/booth/kioskClient";

// Opens the device camera for the booth screen. The browser asks for
// permission once; the page must be served over https (qoyl.live is).
export function useCamera(facing: "user" | "environment") {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<"starting" | "ready" | "error">("starting");
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const start = useCallback(async () => {
    stop();
    setState("starting");
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser cannot use the camera. Open the booth page in Safari or Chrome over https.");
      setState("error");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }
      setState("ready");
    } catch (err) {
      const denied = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
      setError(
        denied
          ? "Camera access is blocked. In the browser settings for this site, allow the camera, then tap Try again."
          : "We could not open the camera. Check that nothing else is using it, then tap Try again."
      );
      setState("error");
    }
  }, [facing, stop]);

  useEffect(() => {
    start();
    return stop;
  }, [start, stop]);

  const capture = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    return captureFrame(video, facing === "user");
  }, [facing]);

  return { videoRef, state, error, start, capture, mirrored: facing === "user" };
}
