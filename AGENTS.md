# Vertix project conventions

- The frontend lives in `frontend/`. Run package commands there and keep TypeScript strict.
- Use the visual tokens in `DESIGN_SYSTEM.md` and the shared Vertix wordmark. Reserve the sculptural animated V for the landing hero. Keep the navigation wordmark static.
- Honor reduced motion and clean up animations, observers, event listeners, PDF tasks, and object URLs when their scope ends.
- Keep demonstration data explicit. Users can preview their local files. Synthetic extraction applies to the included fixtures.
- Keep uploaded files, review notes, and credentials out of persistent browser storage. Only interface preferences belong in localStorage.
- Route document processing through the typed service interface. The frontend uses the demonstration adapter until a backend integration is authorized and implemented.
- For frontend changes, run type checking, linting, Vitest, and a production build. Run the Playwright browser checks when the change affects interaction or layout.
