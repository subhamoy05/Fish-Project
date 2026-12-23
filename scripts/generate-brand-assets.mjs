import sharp from 'sharp'
import { readFile, writeFile, copyFile } from 'node:fs/promises'
import { traceBrandMark } from './trace-brand-mark.mjs'

// The mark is drawn in a 64 × 52 coordinate system. The leaf is a cutout.
const traced = await traceBrandMark()
const mark = (light = false) => `<g transform="translate(0 ${(52-traced.height)/2}) scale(${traced.scale})" fill-rule="evenodd"><path fill="${light ? '#FFFFFF' : '#08377F'}" d="${traced.paths[0]}"/><path fill="#009FF3" d="${traced.paths[1]}"/></g>`
const wrap = (view, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}">${body}</svg>\n`
// Fixed vector letterforms keep the wordmark consistent across platforms.
const word = (light = false) => `<g font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="42" letter-spacing="-2.5"><text x="72" y="41" fill="${light ? '#FFFFFF' : '#082F63'}">Roj<tspan fill="#008FE5">Fresh</tspan></text></g>`
const logo = (light = false) => wrap('0 0 258 52', mark(light) + word(light))
await writeFile('public/logo-mark.svg', wrap('0 0 64 52', mark()))
await writeFile('public/logo.svg', logo())
await writeFile('public/logo-white.svg', logo(true))
// Keep the existing public URL working for callers and cached pages.
await copyFile('public/logo.svg', 'public/rojfresh.svg')
await copyFile('public/logo-white.svg', 'public/rojfresh-dark.svg')
const icon = wrap('0 0 100 100', `<rect width="100" height="100" fill="#FFFFFF"/><g transform="translate(18 24) scale(1) ">${mark()}</g>`)
for (const [name, size] of [['favicon-32x32',32], ['apple-touch-icon',180], ['icon-192',192], ['icon-512',512], ['maskable-icon-512',512]]) {
  await sharp(Buffer.from(icon)).resize(size,size).png().toFile(`public/${name}.png`)
}
await copyFile('public/icon-192.png','public/rojfresh-icon-192.png')
await copyFile('public/icon-512.png','public/rojfresh-icon-512.png')
const png = await readFile('public/favicon-32x32.png')
const header = Buffer.alloc(22)
header.writeUInt16LE(1,2); header.writeUInt16LE(1,4)
header[6]=32; header[7]=32; header.writeUInt16LE(1,10); header.writeUInt16LE(32,12)
header.writeUInt32LE(png.length,14); header.writeUInt32LE(22,18)
await writeFile('public/favicon.ico',Buffer.concat([header,png]))
await copyFile('public/logo-mark.svg','src/app/icon.svg')

const photo = await sharp('public/fish/editorial-hero.webp').resize(640,630,{fit:'cover'}).png().toBuffer()
const overlay = Buffer.from(wrap('0 0 1200 630', `<defs><linearGradient id="fade"><stop stop-color="#082F63"/><stop offset="1" stop-color="#082F63" stop-opacity="0"/></linearGradient></defs><rect width="720" height="630" fill="url(#fade)"/><g transform="translate(64 65) scale(1.65)">${mark(true)}${word(true)}</g><g font-family="Arial,Helvetica,sans-serif" fill="white" font-weight="700"><text x="64" y="320" font-size="62">Order Today,</text><text x="64" y="394" font-size="62" fill="#48D7FF">Fresh Tomorrow</text><text x="64" y="478" font-size="24" font-weight="400">Fresh fish · Morning home delivery</text></g>`))
await sharp({ create: { width:1200,height:630,channels:4,background:'#082F63' } })
  .composite([{input:photo,left:560,top:0},{input:overlay,left:0,top:0}]).jpeg({quality:85,mozjpeg:true}).toFile('public/social-share.jpg')
