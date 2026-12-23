import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, MeshLambertMaterial, ShaderChunk, Vector3 } from 'three'
import type { Material } from 'three'
import type { Box } from '../sim/Hall.ts'
import type { Vec } from '../sim/Shapes.ts'

// A paper lantern is a soft ball of light, not a point, so it can't get endlessly bright on a wall it's nearly touching.
const hard = 'max( pow( lightDistance, decayExponent ), 0.01 )'
if (!ShaderChunk.lights_pars_begin.includes(hard)) throw new Error('three.js has changed how light fades')
ShaderChunk.lights_pars_begin = ShaderChunk.lights_pars_begin.replace(hard, '( pow( lightDistance, decayExponent ) + 0.45 )')

/** Collects flat-coloured shapes into one mesh, as in Whoosh. */
export class Solid {
  private at: number[] = []
  private paint: number[] = []
  private colour = new Color()
  /** A flat piece, anticlockwise from the front. */
  face(colour: string, ...p: Vec[]) {
    this.colour.set(colour)
    for (let i = 1; i + 1 < p.length; i++) for (const v of [p[0]!, p[i]!, p[i + 1]!]) { this.at.push(...v); this.paint.push(this.colour.r, this.colour.g, this.colour.b) }
    return this
  }
  box([a, b, c, d, e, f]: Box, colour: string, top = colour) {
    return this.face(colour, [b, c, f], [b, c, e], [b, d, e], [b, d, f]).face(colour, [a, c, e], [a, c, f], [a, d, f], [a, d, e])
      .face(top, [a, d, f], [b, d, f], [b, d, e], [a, d, e]).face(colour, [a, c, e], [b, c, e], [b, c, f], [a, c, f])
      .face(colour, [a, c, f], [b, c, f], [b, d, f], [a, d, f]).face(colour, [b, c, e], [a, c, e], [a, d, e], [b, d, e])
  }
  /** A straight bar between two points. */
  bar(from: Vec, to: Vec, thick: number, colour: string) {
    const a = new Vector3(...from), b = new Vector3(...to), along = b.clone().sub(a), length = along.length()
    const box = new BoxGeometry(thick, thick, length)
    box.applyMatrix4(new Matrix4().lookAt(b, a, Math.abs(along.y) > length * 0.99 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).setPosition(a.add(b).multiplyScalar(0.5)))
    return this.add(box, colour)
  }
  add(shape: BufferGeometry, colour: string) {
    const geometry = shape.index ? shape.toNonIndexed() : shape, position = geometry.attributes.position!
    this.colour.set(colour)
    for (let i = 0; i < position.count; i++) { this.at.push(position.getX(i), position.getY(i), position.getZ(i)); this.paint.push(this.colour.r, this.colour.g, this.colour.b) }
    geometry.dispose(); shape.dispose()
    return this
  }
  mesh(material: Material = new MeshLambertMaterial({ vertexColors: true })) {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.at), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(this.paint), 3))
    g.computeVertexNormals()
    return new Mesh(g, material)
  }
}
