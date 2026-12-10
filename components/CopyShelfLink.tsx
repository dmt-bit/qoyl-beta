"use client";

import { useState } from "react";

// "Share this shelf" button for the public shelf page. Uses the phone's share
// sheet when there is one, otherwise copies the link.
export default function CopyShelfLink({ className }: { className?: string }) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = window.location.href;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "My Qoyl shelfie", url });
        return;
      } catch {
        // Cancelled or unsupported: fall through to copying the link.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", url);
    }
  }

  return (
    <button type="button" onClick={share} className={className}>
      {copied ? "Link copied!" : "Share this shelf"}
    </button>
  );
}
