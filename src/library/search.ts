import type { StampDefinition } from '@/types/library';
import { categories } from './categories';
import { allStamps } from './index';

/** Lowercase without accents, so "sofa" finds "Sofá". */
export const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');

/** Other names people use for a symbol, in both languages. */
const otherNames: Record<string, string> = {
  'bed-single': 'twin individual cama sencilla recamara dormitorio bedroom',
  'bed-double': 'queen king matrimonial recamara dormitorio bedroom',
  'sofa-2seat': 'couch loveseat sillon living sala',
  'sofa-3seat': 'couch sillon living sala',
  armchair: 'butaca poltrona sofa individual lounge',
  'dining-table': 'comedor mesa rectangular',
  'dining-table-round': 'comedor mesa circular dining',
  desk: 'office oficina estudio mesa de trabajo workstation',
  chair: 'asiento seat stool taburete',
  wardrobe: 'ropero closet placard guardarropa',
  bookshelf: 'librero biblioteca estante repisa shelves shelf bookcase',
  'tv-stand': 'television televisor mueble tv screen pantalla media centro de entretenimiento',
  'coffee-table': 'mesita mesa ratona mesa baja',
  'closet-sliding': 'placard ropero armario wardrobe',
  'closet-hinged': 'placard ropero armario wardrobe',
  'closet-walkin': 'dressing walk in ropero armario wardrobe',
  toilet: 'wc excusado retrete taza sanitario',
  sink: 'lavamanos washbasin basin vanity',
  bathtub: 'tina banera bath',
  shower: 'regadera ducha',
  bidet: 'bide',
  'stove-4burner': 'estufa hornilla fogon cooker range hob oven horno placa',
  'stove-6burner': 'estufa hornilla fogon cooker range hob oven horno placa',
  fridge: 'refrigerator nevera heladera frigorifico freezer congelador',
  'kitchen-sink': 'tarja lavaplatos pileta',
  counter: 'mesada meson barra worktop countertop mueble bajo cabinet gabinete',
  dishwasher: 'lavaplatos lavatrastes',
  microwave: 'horno oven',
  washer: 'washing machine laundry',
  dryer: 'secadora tumble',
  'laundry-sink': 'pileta batea utility tub',
  'ironing-board': 'burro de planchar plancha iron',
  car: 'auto carro coche automovil vehicle vehiculo',
  'car-suv': 'auto carro coche automovil camioneta vehicle vehiculo car',
  'car-pickup': 'auto carro coche truck vehicle vehiculo car',
  'tree-small': 'planta plant',
  'tree-large': 'planta plant',
  'tree-maple': 'tree arbol',
  'tree-pine': 'tree arbol conifer conifera',
  'tree-palm': 'tree arbol palma tropical',
  bush: 'shrub planta seto hedge',
  'parking-spot': 'estacionamiento cochera garage garaje parqueo parqueadero cajon',
  bench: 'banca asiento seat',
  pool: 'alberca pileta swimming',
  'person-standing': 'people gente figure figura human hombre mujer',
  'person-sitting': 'people gente figure figura human',
  'person-walking': 'people gente figure figura human',
  'person-child': 'kid nina infantil person persona',
  'group-people': 'gente personas',
  wheelchair: 'accessible accesible discapacidad disabled ada',
  'potted-plant': 'maceta matera flower planter',
  'rug-rectangular': 'carpet tapete',
  'rug-round': 'carpet tapete circular',
  painting: 'picture frame pintura marco art arte',
  mirror: 'looking glass luna',
  vase: 'jarron flowers flores',
  clock: 'hora time',
  curtain: 'drape blind persiana visillo',
  'floor-lamp': 'light luz standing',
  'table-lamp': 'light luz desk velador',
  'ceiling-lamp': 'light luz plafon',
  chandelier: 'light luz lamp lampara arana',
  'wall-sconce': 'light luz lamp lampara',
  'recessed-light': 'downlight spot foco lamp lampara ojo de buey',
  'pendant-light': 'lamp lampara hanging',
  'track-light': 'lamp lampara spots focos rail',
  'glass-sliding-door': 'patio cristal ventanal corredera',
  'glass-sliding-window': 'cristal ventanal corredera',
  'glass-curtain-wall': 'cristal facade fachada ventanal vidriera',
  'light-dome': 'skylight claraboya lucernario',
};

const haystacks = new Map(allStamps.map((stamp) => {
  const category = categories.find(({ id }) => id === stamp.category);
  return [stamp.id, fold([stamp.name, stamp.nameEs, otherNames[stamp.id], category?.name, category?.nameEs].join(' '))];
}));

/** How well a symbol fits the words: 3 by its own name, 2 by another name, 1 by a piece of its name, 0 not at all. */
function fit(stamp: StampDefinition, words: string[]): number {
  const name = ` ${fold(`${stamp.name} ${stamp.nameEs}`)}`;
  const all = ` ${haystacks.get(stamp.id) ?? ''}`;
  // From the start of a word first, so "tina" is a bathtub before it is a cortina.
  if (words.every((word) => name.includes(` ${word}`))) return 3;
  if (words.every((word) => all.includes(` ${word}`))) return 2;
  return words.every((word) => name.includes(word) || all.includes(` ${word}`)) ? 1 : 0;
}

/** Library symbols for a search in either language, the closest names first. */
export function searchStamps(query: string, stamps: StampDefinition[] = allStamps): StampDefinition[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return stamps;
  const found = stamps.map((stamp) => ({ stamp, rank: fit(stamp, words) })).filter(({ rank }) => rank > 0);
  return found.sort((a, b) => b.rank - a.rank).map(({ stamp }) => stamp);
}

/** Other words for commands, by command id. */
export const commandWords: Record<string, string> = {
  'tool.select': 'move mover cursor pointer puntero arrow flecha pick',
  'tool.wall': 'pared tabique partition',
  'tool.door': 'entrada acceso opening',
  'tool.window': 'ventanal opening',
  'tool.room': 'espacio cuarto habitacion area superficie space',
  'tool.stair': 'steps escalones gradas',
  'tool.stamp': 'furniture muebles library biblioteca symbol simbolo object objeto',
  'tool.dimension': 'cota medida acotar measurement',
  'tool.measure': 'distance distancia ruler regla tape cinta',
  'tool.text': 'label etiqueta note nota rotulo',
  'tool.archline': 'line linea lot lote axis eje setback retiro colindancia',
  'tool.shape': 'rectangle rectangulo circle circulo polygon poligono',
  'tool.eraser': 'delete eliminar remove quitar rubber goma',
  'edit.undo': 'back atras revert',
  'edit.redo': 'forward again repetir',
  'edit.duplicate': 'copy copiar clone clonar',
  'edit.delete': 'remove quitar erase borrar eliminar',
  'arrange.rotate': 'turn girar',
  'arrange.rotateFine': 'turn girar',
  'arrange.mirrorX': 'flip espejo reflect voltear invertir mirror horizontal',
  'arrange.mirrorY': 'flip espejo reflect voltear invertir mirror vertical',
  'arrange.front': 'order orden top encima',
  'arrange.back': 'order orden bottom debajo',
  'arrange.lock': 'freeze fijar protect',
  'arrange.hide': 'invisible',
  'arrange.showAll': 'visible unhide',
  'plan.rooms': 'espacios cuartos habitaciones area',
  'plan.dimensions': 'cotas acotar medidas',
  'plan.addFloor': 'level nivel storey story planta',
  'view.fit': 'zoom extents encuadrar todo',
  'view.snap': 'iman magnet ajustar',
  'view.ortho': 'orthogonal ortogonal straight recto',
  'view.grid': 'reticula malla',
  'view.3d': 'model modelo walk recorrido render',
  'view.shortcuts': 'keys teclas atajos help ayuda',
  'file.save': 'download descargar guardar',
  'file.open': 'load cargar import importar',
  'file.export': 'pdf png svg dxf autocad print imprimir image imagen download descargar',
};
