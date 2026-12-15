
/** @type {import('tailwindcss').Config} */

export default {
  // Files where Tailwind should detect class names.
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],

  theme: {
    // Extend Tailwind's defaults instead of replacing them.
    extend: {
      colors: {
        "deep-plum": "#080909",
        // Gethéva brand colors
        brand: {
          DEFAULT: "#D4AF37",
          dark: "#A98228",
          light: "#E7C76A",
          soft: "#F1F1ED",
        },

        secondary: {
          DEFAULT: "#E7C76A",
          dark: "#A98228",
          light: "#F3D88A",
          soft: "#F1F1ED",
        },

        accent: {
          DEFAULT: "#D4AF37",
          dark: "#A98228",
          light: "#E7C76A",
          soft: "#F1F1ED",
        },

        champagne: {
          DEFAULT: "#D4AF37",
          light: "#E7C76A",
          dark: "#A98228",
          soft: "#FFF3D6",
          ink: "#593B12",
          border: "#E8D5A0",
        },

        dark: {
          surface: "#171A1C",
          primary: "#F7F7F4",
          secondary: "#C0C2BE",
          muted: "#969A96",
          border: "#292D30",
        },

        // Application surfaces
        app: {
          DEFAULT: "#FFFFFF",
          muted: "#F7F7F5",
        },

        surface: {
          DEFAULT: "#FFFFFF",
          elevated: "#151819",
          dark: "#171A1C",
          muted: "#F7F7F5",
        },

        // Text hierarchy
        text: {
          DEFAULT: "#202326",
          secondary: "#555B60",
          muted: "#777D80",
          inverse: "#080909",
        },

        // Borders and separators
        border: {
          DEFAULT: "#E5E5DF",
          strong: "#C9CBC5",
        },

        // Semantic feedback
        success: {
          DEFAULT: "#21845A",
          dark: "#176642",
          soft: "#E8F5ED",
        },

        warning: {
          DEFAULT: "#8C5410",
          dark: "#6D400B",
          soft: "#FFF5DF",
        },

        danger: {
          DEFAULT: "#C43D3D",
          dark: "#9F2929",
          soft: "#FCECEC",
        },

        info: {
          DEFAULT: "#3576B8",
          dark: "#255B91",
          soft: "#EAF2FB",
        },
      },

      // Typography
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        heading: [
          "Manrope",
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
      },

      fontSize: {
        "2xs": ["0.6875rem", { lineHeight: "1rem" }],
      },

      // Spacing additions
      spacing: {
        "18": "4.5rem",
        "22": "5.5rem",
      },

      // Consistent rounded corners
      borderRadius: {
        card: "0.875rem",
        control: "0.625rem",
      },

      // Elevation
      boxShadow: {
        card: "0 8px 24px rgba(0, 0, 0, 0.24)",
        elevated: "0 16px 36px rgba(0, 0, 0, 0.36)",
        dropdown: "0 12px 32px rgba(0, 0, 0, 0.42)",
      },

      // Animation
      transitionDuration: {
        "250": "250ms",
      },

      // Layout
      maxWidth: {
        "8xl": "90rem",
      },
    },
  },

  plugins: [],
}
