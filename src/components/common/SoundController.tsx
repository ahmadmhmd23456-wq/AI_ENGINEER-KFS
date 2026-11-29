"use client";

import React, { useEffect, useState } from "react";
import { Volume2, VolumeX, ArrowUp } from "lucide-react";
import {
  isSoundEnabled,
  toggleSound,
  playScrollSwoosh,
  playWhoosh,
  playCyberClick,
} from "@/lib/sound";

export default function SoundController() {
  const [soundOn, setSoundOn] = useState(true);
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    setSoundOn(isSoundEnabled());

    // Scroll listener for smooth aerodynamic cyber air-swoosh sound when scrolling down
    let lastScrollY = window.scrollY;
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      setShowBackToTop(currentScrollY > 250);

      if (currentScrollY > lastScrollY + 65 && currentScrollY > 60) {
        playScrollSwoosh();
        lastScrollY = currentScrollY;
      } else if (currentScrollY < lastScrollY - 65) {
        lastScrollY = currentScrollY;
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const handleToggleSound = () => {
    const newState = toggleSound();
    setSoundOn(newState);
  };

  const scrollToTop = () => {
    playWhoosh();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="fixed bottom-5 left-5 z-50 flex flex-col items-center gap-3">
      {/* زر العودة لأعلى الشاشة بتأثير العوم float-bob ومؤثر صوتي Whoosh */}
      {showBackToTop && (
        <button
          onClick={scrollToTop}
          className="float-bob w-11 h-11 rounded-full bg-[#262934] hover:bg-[#323644] text-[#f5f5f7] flex items-center justify-center shadow-lg border border-white/[0.1] transition-all hover:scale-105 active:scale-95 group"
          title="العودة لأعلى"
          aria-label="العودة لأعلى"
        >
          <ArrowUp className="w-5 h-5 group-hover:-translate-y-0.5 transition-transform" />
        </button>
      )}

      {/* زر التحكم في المؤثرات الصوتية (تشغيل / كتم) */}
      <button
        onClick={handleToggleSound}
        className={`w-11 h-11 rounded-full flex items-center justify-center transition-all shadow-lg hover:scale-105 active:scale-95 border ${
          soundOn
            ? "bg-[#15171e]/95 hover:bg-[#1e212b] text-[#f5f5f7] border-white/[0.12]"
            : "bg-[#101218]/90 hover:bg-[#15171e] text-[#8e8e93] border-white/[0.07]"
        }`}
        title={soundOn ? "المؤثرات الصوتية مفعلة (انقر للكتم)" : "المؤثرات الصوتية مكتومة (انقر للتشغيل)"}
        aria-label="تبديل الصوت"
      >
        {soundOn ? (
          <Volume2 className="w-5 h-5 text-[#409CFF]" />
        ) : (
          <VolumeX className="w-5 h-5 text-[#8e8e93]" />
        )}
      </button>
    </div>
  );
}
