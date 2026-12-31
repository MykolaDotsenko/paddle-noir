import { Color, MeshLambertMaterial } from 'three';

import { plain } from './materials.js';
import { paintSigns } from './signs.js';

/**
 * Stage 1 of the materials.
 *
 * @import { Host, Materials } from './materials.js'
 */

/** Still matte, with names for all that the city is built of. @param {Host} host @returns {Materials} */
export function matte(host) {
  const white = () => new MeshLambertMaterial();
  /** Of things made of several pieces, each piece with a color of its own. */
  const pieced = () => new MeshLambertMaterial({ vertexColors: true });
  const signs = new MeshLambertMaterial({ map: paintSigns(host.canvas) });

  return {
    ...plain(),
    city: {
      brick: white(), plaster: white(), panel: white(), office: white(), trim: white(), glass: white(), shop: white(), metal: white(),
      awning: white(), sash: white(), landing: white(), flight: white(), wire: white(), road: white(), walk: white(),
      cooler: pieced(), tank: pieced(), antenna: pieced(), lamp: pieced(), signal: pieced(), bridge: pieced(),
      line: new MeshLambertMaterial({ color: new Color(0xe9e6da) }),
      signs,
      carPaint: white(), carGlass: white(), carDark: white(), carLamp: white(),
    },
  };
}
