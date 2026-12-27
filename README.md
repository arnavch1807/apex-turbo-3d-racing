# APEX TURBO — 3D Car Racing Game

A 3D arcade car racing game built with **Three.js**, **Vite**, **Web Audio API**, and **WebSockets**.

## Features
- **3 Race Tracks**: Emerald GP (Daylight), Sunset Speedway (Golden Hour), Neon Cyber (Night)
- **3 Car Classes**: Apex V8, Drift King, Nitro Hyper
- **Arcade Physics**: Drift Mini-Turbo, Slipstream Drafting, Nitro Boost with radial motion blur, and suspension body roll
- **Game Modes**: Solo vs AI, Time Trial (with Ghost Car), and Online/LAN Multiplayer Rooms (with AI fill & Quick Chat)
- **Power-Ups & Weather**: EMP Shockwave, Plasma Shield, Oil Slick, Mega Nitro, plus Clear & Rain weather modes
- **Procedural Audio & Effects**: Dual-oscillator engine, tire screech, nitro whoosh, curb rumble, crowd ambiance, skid marks, and finish fireworks

## Running Locally
```bash
npm install
npm run server   # Starts the WebSocket multiplayer server on port 3001
npm run dev      # Starts the Vite dev server on port 5173
```
