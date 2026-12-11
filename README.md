# PLINTH — Model 01 // Analog Ambient Deck

An interactive, minimalist analog ambient turntable deck built with Vanilla JavaScript, HTML5 Canvas, and the Web Audio API. Designed with a tactile, Dieter Rams–inspired hardware aesthetic.

## Features

- **Tactile Turntable Interface:** Drag-and-drop or tap to load ambient vinyl pressings onto the platter, complete with a functional tonearm (`CUE ARM`) and `QUARTZ LOCK` indicator.
- **Web Audio Engine:** Real-time audio playback and synthesis powered by the native Web Audio API.
- **Analog-Style Controls:**
  - **Volume:** Smooth output gain control (in dB).
  - **Texture:** Real-time analog texture/grain modulation (%).
  - **Pitch:** Fine-tune playback pitch and speed.
  - **RPM Switch:** Toggle between `33.3` and `45` RPM playback speeds.
- **Live Telemetry Bar:** Real-time readouts for `STATE`, `SPEED (RPM)`, `PITCH (%)`, `OUTPUT (dB)`, and `PEAK (Hz)`.
- **Ambient Canvas Visualizer:** Subtle, responsive visual feedback rendered via HTML5 Canvas.

## Project Structure

```text
plinth-ambient-deck-v1/
├── index.html             # Main application markup
├── styles.css             # Minimalist hardware-inspired styling
└── js/
    ├── main.js            # Application entry point & state initialization
    ├── audio-engine.js    # Web Audio API routing, pitch, texture & telemetry
    ├── turntable.js       # Platter rotation, tonearm & drag-and-drop logic
    ├── controls.js        # Rotary knobs (Volume, Texture, Pitch) & RPM switch
    ├── tracks.js          # Ambient pressings catalog & track data
    └── ambient-canvas.js  # Canvas-based ambient visual rendering
```

## Getting Started

Because **PLINTH** is built with pure Vanilla JS and CSS, there is no build step required.

1. **Clone the repository:**
   ```bash
   git clone https://github.com/USERNAME/plinth-ambient-deck-v1.git
   cd plinth-ambient-deck-v1
   ```

2. **Run locally:**
   Open `index.html` using a local development server (such as the **Live Server** extension in VS Code) to ensure Web Audio API and ES modules work without CORS restrictions.

## Usage

1. Browse the **Ambient Pressings** shelf at the bottom of the deck.
2. **Drag and drop** a vinyl record onto the platter (or tap to load).
3. Click **CUE ARM** to drop the needle and begin playback.
4. Adjust **Volume**, **Texture**, **Pitch**, and **33/45 RPM** to shape the ambient soundscape.

## Tech Stack

- **HTML5** & **CSS3**
- **Vanilla JavaScript (ES6+)**
- **Web Audio API**
- **HTML5 Canvas**

## License

This project is open source and available under the [MIT License](LICENSE).