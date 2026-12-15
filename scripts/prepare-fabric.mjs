/**
 * Packs a photo-scanned fabric into the two textures of the 3D preview:
 *
 *   npm run fabric -- path/to/downloaded/files
 *
 * Source: "Terlenka" (woven polyester, 10.5 x 10.5 in) by colormass and Rico
 * Cilliers, CC0, https://polyhaven.com/a/terlenka. Needed are the 2k JPGs
 * terlenka_diff, terlenka_arm and terlenka_nor_gl.
 */
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'

// Twice this is not visible, not even at the closest zoom, but takes four times the memory.
const SIZE = 1024
const OUT = 'src/preview3d/fabric'
const folder = process.argv[2]
if (!folder) throw new Error('Usage: npm run fabric -- <folder with the Terlenka JPGs>')

const load = (map) =>
  sharp(join(folder, `terlenka_${map}_2k.jpg`)).resize(SIZE, SIZE, { fit: 'fill' }).removeAlpha()
const raw = (image) => image.raw().toBuffer()

const photo = await raw(load('diff').greyscale().toColourspace('b-w'))
// Large stains in the photo would show up as a grid once the texture repeats.
const margin = 256
const blurred = await raw(
  sharp(
    await sharp(photo, { raw: { width: SIZE, height: SIZE, channels: 1 } })
      .extend({ top: margin, bottom: margin, left: margin, right: margin, extendWith: 'repeat' })
      .blur(40)
      .png()
      .toBuffer(),
  )
    .extract({ left: margin, top: margin, width: SIZE, height: SIZE })
    .toColourspace('b-w'),
)
const arm = await raw(load('arm'))

// Red: brightness of the threads, where 128 leaves the printed color as it is.
// Green: roughness. Blue: shadows between the threads.
const threads = Buffer.alloc(SIZE * SIZE * 3)
for (let i = 0; i < SIZE * SIZE; i++) {
  threads[i * 3] = Math.min(255, (photo[i] / blurred[i]) * 128)
  threads[i * 3 + 1] = arm[i * 3 + 1]
  threads[i * 3 + 2] = arm[i * 3]
}

await mkdir(OUT, { recursive: true })
const report = [
  await sharp(threads, { raw: { width: SIZE, height: SIZE, channels: 3 } })
    .webp({ quality: 72, smartSubsample: true })
    .toFile(`${OUT}/threads.webp`),
  await load('nor_gl').webp({ quality: 74, smartSubsample: true }).toFile(`${OUT}/relief.webp`),
]
console.log(report.map((r) => `${Math.round(r.size / 1024)} KB`).join(', '))
