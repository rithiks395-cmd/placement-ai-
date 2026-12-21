/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        void: "#090B0E",
        ink: "#090B0E",
        raisedink: "#0D1016",
        panel: "#11141A",
        obsidian: "#11141A",
        lime: "#C8FF32",
        electric: "#C8FF32",
        violet: "#9D8CFF",
        neon: "#9D8CFF",
        mint: "#82F7D8",
        cyanpulse: "#82F7D8",
        softwhite: "#D5DAE3",
        mutedgrey: "#B4BCC9",
        mutedtext: "#B4BCC9",
        softviolet: "#B9ADFF",
        deepviolet: "#7B68E8",
        roseaccent: "#FDA4AF",
      },
      fontFamily: {
        intro: ["Anybody", "Manrope", "system-ui", "sans-serif"],
        sans: ["Inter", "Manrope", "system-ui", "-apple-system", "sans-serif"],
        display: ["Manrope", "Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Consolas", "monospace"],
      },
      boxShadow: {
        glow: "0 14px 38px -12px rgba(200, 255, 50, 0.35)",
        neon: "0 16px 42px -12px rgba(157, 140, 255, 0.38)",
        cyan: "0 10px 28px -10px rgba(130, 247, 216, 0.28)",
      },
      backgroundImage: {
        "brand-gradient": "linear-gradient(100deg, #C8FF32 0%, #82F7D8 55%, #B9ADFF 100%)",
        "lime-gradient": "linear-gradient(135deg, #D8FF4E 0%, #C8FF32 55%, #A9EA1A 100%)",
        "surface-gradient": "linear-gradient(180deg, rgba(17,20,26,0.95) 0%, rgba(13,16,22,0.98) 100%)",
      },
      keyframes: {
        floatSlow: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-8px)" },
        },
        shimmerSweep: {
          "0%": { backgroundPosition: "0% 50%" },
          "50%": { backgroundPosition: "100% 50%" },
          "100%": { backgroundPosition: "0% 50%" },
        },
      },
      animation: {
        "float-slow": "floatSlow 5.5s ease-in-out infinite",
        "shimmer-sweep": "shimmerSweep 6s ease infinite",
      },
    },
  },
  plugins: [],
};
