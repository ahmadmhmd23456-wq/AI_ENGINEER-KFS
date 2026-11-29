"use client";

import React, { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";

export default function SoundController() {
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 250);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  if (!showBackToTop) return null;

  return (
    <div className="fixed bottom-20 sm:bottom-5 left-5 z-40">
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        className="w-11 h-11 rounded-full bg-[#262934] hover:bg-[#323644] text-[#f5f5f7] flex items-center justify-center shadow-lg border border-white/[0.1] transition-all hover:scale-105 active:scale-95 group"
        title="العودة لأعلى"
        aria-label="العودة لأعلى"
      >
        <ArrowUp className="w-5 h-5 group-hover:-translate-y-0.5 transition-transform" />
      </button>
    </div>
  );
}
