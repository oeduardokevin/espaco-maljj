import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    container: {
      center: true,
      padding: "1rem",
      screens: { "2xl": "1240px" },
    },
    extend: {
      fontFamily: {
        // Fraunces: serifa elegante e legível em títulos (peso 600), conversa com a logo sem perder leitura.
        display: ['"Fraunces Variable"', '"Fraunces"', "Georgia", "serif"],
        // Manrope: sem serifa de leitura fácil (x-height alta, números claros) para todo o texto.
        sans: ['"Manrope Variable"', '"Manrope"', "system-ui", "sans-serif"],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive) / <alpha-value>)",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        success: "hsl(var(--success) / <alpha-value>)",
        warning: "hsl(var(--warning) / <alpha-value>)",
        info: "hsl(var(--info) / <alpha-value>)",
        plum: "hsl(var(--plum) / <alpha-value>)",
        espresso: {
          DEFAULT: "hsl(var(--espresso) / <alpha-value>)",
          2: "hsl(var(--espresso-2) / <alpha-value>)",
          3: "hsl(var(--espresso-3) / <alpha-value>)",
          fg: "hsl(var(--espresso-fg) / <alpha-value>)",
          muted: "hsl(var(--espresso-muted) / <alpha-value>)",
        },
        gold: {
          DEFAULT: "hsl(var(--gold) / <alpha-value>)",
          soft: "hsl(var(--gold-soft) / <alpha-value>)",
          deep: "hsl(var(--gold-deep) / <alpha-value>)",
          bright: "hsl(var(--gold-bright) / <alpha-value>)",
        },
        ink: "hsl(var(--ink))",
        surface: "hsl(var(--surface))",
        // sobreposição neutra que se adapta ao tema (hover, trilhas, alças)
        tint: "rgb(var(--tint) / <alpha-value>)",
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 4px)",
        sm: "calc(var(--radius) - 8px)",
        xl: "calc(var(--radius) + 4px)",
        "2xl": "calc(var(--radius) + 10px)",
      },
      // Passos de transparência usados no sistema (o Tailwind só gera 5, 10, 15...).
      opacity: {
        3: "0.03", 4: "0.04", 6: "0.06", 7: "0.07", 8: "0.08", 9: "0.09",
        12: "0.12", 14: "0.14", 16: "0.16", 18: "0.18", 22: "0.22", 28: "0.28",
      },
      boxShadow: {
        card: "0 1px 2px rgb(var(--shadow-rgb) / 0.06), 0 6px 18px -12px rgb(var(--shadow-rgb) / 0.28)",
        lift: "0 2px 4px rgb(var(--shadow-rgb) / 0.06), 0 18px 36px -18px rgb(var(--shadow-rgb) / 0.42)",
        pop: "0 24px 60px -24px rgb(var(--shadow-rgb) / 0.55)",
      },
      letterSpacing: {
        label: "0.08em",
      },
      transitionTimingFunction: {
        // Curva "líquida": sai rápido e assenta devagar.
        liquid: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        drift: {
          "0%, 100%": { transform: "translate3d(0,0,0) scale(1)" },
          "50%": { transform: "translate3d(4%, -3%, 0) scale(1.08)" },
        },
        shimmer: {
          from: { backgroundPosition: "200% 0" },
          to: { backgroundPosition: "-200% 0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.25s cubic-bezier(0.22, 1, 0.36, 1)",
        "accordion-up": "accordion-up 0.25s cubic-bezier(0.22, 1, 0.36, 1)",
        drift: "drift 22s ease-in-out infinite",
        "drift-slow": "drift 34s ease-in-out infinite reverse",
        shimmer: "shimmer 2.2s linear infinite",
      },
    },
  },
  plugins: [animate],
} satisfies Config;
