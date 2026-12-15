import { property } from 'three/tsl'

/**
 * What a material sends to bloom. Only lamps assign it, so bright fabric and white
 * logos stay crisp. It is a plain shader variable, not an extra output of the
 * material, so lamps can also be drawn without the bloom pipeline.
 */
export const glow = property('vec3', 'Glow')
