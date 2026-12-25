# EasyPlans

A free floor plan editor that runs in the browser, for students, architects and anyone planning a space. The interface is in English and Spanish.

## English

### What it does

- **Plan**: walls that join by themselves, doors, windows, rooms with their area, stairs, furniture, shapes, text, dimensions, and lines for lots and axes. Type exact lengths while drawing.
- **Several floors**, with the walls of the floor below as a guide.
- **3D** view with a cutaway and a first-person walkthrough.
- **Export** to PDF, PNG, SVG and DXF. Pages print to scale with a title block, scale bar and north arrow.
- **Units**: meters, centimeters, millimeters, feet and inches.
- **Files**: projects are saved as `.easyplan` files and kept in the browser between visits.

Press `Ctrl+K` in the app to find any command and `?` to see every key. The full guide is in the help menu, or in `public/manual.html`.

### Development

```bash
npm install
npm run dev
```

### Checks

```bash
npm test
npm run lint
npm run build
```

`npm run build` also checks the types.

### Where things are

| Folder | What it holds |
| --- | --- |
| `src/commands` | Every action, with its key, used by the menus, the command palette and the keyboard |
| `src/tools` | The drawing tools |
| `src/engine` | Geometry, snapping, exports and 3D views, without any interface |
| `src/renderer` | Drawing the plan on canvas and the 3D scene |
| `src/store` | The project, undo, saving and loading |
| `src/components` | The interface |
| `src/library` | Symbols and the sample house |

All measurements are stored in meters.

## Español

### Qué hace

- **Planta**: muros que se unen solos, puertas, ventanas, cuartos con su área, escaleras, muebles, formas, texto, cotas y líneas para lotes y ejes. Escribe medidas exactas mientras dibujas.
- **Varios pisos**, con los muros del piso de abajo como guía.
- Vista **3D** con corte y recorrido en primera persona.
- **Exporta** a PDF, PNG, SVG y DXF. Las hojas se imprimen a escala, con cuadro de título, escala gráfica y flecha del norte.
- **Unidades**: metros, centímetros, milímetros, pies y pulgadas.
- **Archivos**: los proyectos se guardan como `.easyplan` y se conservan en el navegador entre visitas.

Pulsa `Ctrl+K` en la app para encontrar cualquier comando y `?` para ver todas las teclas. La guía completa está en el menú de ayuda o en `public/manual.html`.

### Desarrollo

```bash
npm install
npm run dev
```

### Revisiones

```bash
npm test
npm run lint
npm run build
```

`npm run build` también revisa los tipos.
