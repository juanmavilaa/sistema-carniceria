// Genera la licencia de ESTE equipo. Se ejecuta una sola vez, en la PC donde va a funcionar el sistema.
// Uso: npm run generate-license            (crea la licencia)
//      npm run generate-license -- --reemplazar   (solo si hay que cambiarla, por ejemplo tras cambiar de PC)
// IMPORTANTE: este archivo no debería quedar en las copias que se entregan a otros equipos.
import { generarLicencia } from '../src/licencia/licencia.js';

try {
  const r = await generarLicencia({ reemplazar: process.argv.includes('--reemplazar') });
  console.log(`Listo. Licencia creada para este equipo (${r.identificadores} de 3 identificadores).`);
  console.log(`Archivo: ${r.ruta}`);
  console.log('No lo borres ni lo muevas: sin ese archivo el sistema no inicia.');
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
