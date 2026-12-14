// Run with node --env-file=.env.local supabase/seed-catalog.mjs
import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
const groups = [
  ['Daily Essentials', 'নিত্যদিনের মাছ', [
    ['Rohu','রুই মাছ',320], ['Catla','কাতলা মাছ',380], ['Mrigal','মৃগেল মাছ',280],
    ['Bata','বাটা মাছ',300], ['Tilapia','তেলাপিয়া মাছ',220], ['Pangas','পাঙ্গাস মাছ',200]]],
  ['Bengali Special','বাংলার বিশেষ মাছ', [
    ['Pabda','পাবদা মাছ',500], ['Tangra','ট্যাংরা মাছ',480], ['Koi','কই মাছ',450],
    ['Magur','মাগুর মাছ',650], ['Parshe','পারশে মাছ',450], ['Mola','মৌরলা মাছ',350]]],
  ['Premium Fish','প্রিমিয়াম মাছ', [
    ['Hilsa','ইলিশ মাছ',1400], ['Bhetki','ভেটকি মাছ',750],
    ['Silver Pomfret','সাদা পমফ্রেট মাছ',700], ['Chital','চিতল মাছ',800]]],
  ['Prawns & Seafood','চিংড়ি ও সামুদ্রিক মাছ', [
    ['Tiger Prawn','বাগদা চিংড়ি',850], ['Golda Prawn','গলদা চিংড়ি',950],
    ['Medium Prawn','মাঝারি চিংড়ি',550], ['Mud Crab','কাঁকড়া',550]]],
]
const featured = new Set(['Rohu','Catla','Pabda','Tangra','Hilsa','Bhetki','Tiger Prawn','Medium Prawn'])
const large = new Set(['Rohu','Catla','Mrigal','Pangas','Hilsa','Bhetki','Chital'])
const slugify = name => name.toLowerCase().replace(/ & /g,' ').replaceAll(' ','-')
const read = async query => (await query.throwOnError()).data
const marker = 'launch_catalog_20_v1'
const table = name => db.from(name)
const setting = async key => (await read(table('business_settings').select('value').eq('key',key).maybeSingle()))?.value
const save = (key,value) => read(table('business_settings').upsert({key,value}))
const date = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())

async function run() {
  if (await setting(marker)) { console.log('Launch seed already applied.'); return }
  const bucket = db.storage.from('product-images')
  const objectPath = 'placeholders/launch-photo-pending.webp'
  const bytes = await sharp('public/fish/photo-pending.svg').webp().toBuffer()
  const upload = await bucket.upload(objectPath,bytes,{contentType:'image/webp',upsert:true})
  if(upload.error) throw upload.error
  const placeholder = bucket.getPublicUrl(objectPath).data.publicUrl
  const existing = await read(table('products').select('id,slug,sku'))
  const metadata = await setting('product_metadata') ?? {}
  const combos = await setting('combo_packs') ?? []
  const options = await read(table('preparation_options').select('id,code'))
  for (const [code,en,bn] of [
    ['whole','Whole Fish','গোটা মাছ'],['cleaned_whole','Cleaned Fish','পরিষ্কার মাছ'],
    ['bengali_curry_cut','Bengali Curry Cut','ঝোল কাট'],['steak_cut','Steak Cut','স্টেক কাট'],
    ['head_piece','Head Piece','মাথার অংশ'],['boneless_fillet','Boneless Fillet','কাঁটা ছাড়া ফিলে'],
    ['whole_prawn','Whole Prawn','গোটা চিংড়ি'],['prawn_cleaned','Cleaned Prawn','পরিষ্কার চিংড়ি'],
    ['prawn_deveined','Deveined Prawn','শিরা ছাড়া চিংড়ি'],['prawn_shell_removed','Shell Removed','খোসা ছাড়া'],
    ['whole_crab','Whole Crab','গোটা কাঁকড়া'],['crab_cleaned','Cleaned Crab','পরিষ্কার কাঁকড়া'],
  ]) {
    if (!options.some(p=>p.code===code)) options.push(await read(table('preparation_options').insert({code,name:{en,bn},active:true}).select('id,code').single()))
  }
  const keep = [], categories = []
  for (const [en,bn,items] of groups) {
    const category = await read(table('categories').upsert({slug:slugify(en),name:{en,bn},active:true,archived:false,sort_order:categories.length+1,image_path:placeholder},{onConflict:'slug'}).select('id').single())
    categories.push(category.id)
    for (const [name,bengali,price] of items) {
      const slug = slugify(name)
      const sku = 'TM-'+slug.toUpperCase()
      const previous = existing.find(p=>p.slug===slug) ?? existing.find(p=>p.sku===sku)
      const fields = {slug,name:{en:name,bn:bengali},category_id:category.id,active:true,archived:false,
        image_path:placeholder,featured:featured.has(name),discount_percent:0,discount_paise:0,sort_order:keep.length+1}
      const product = await read((previous ? table('products').update(fields).eq('id',previous.id) :
        table('products').insert({...fields,sku,description:{en:name+' prepared to your preference.',bn:bengali}})).select('id').single())
      keep.push(product.id)
      const pid = product.id
      const paise = price*100
      const latest = await read(table('daily_prices').select('purchase_price_paise').eq('product_id',pid).lte('effective_date',date).order('effective_date',{ascending:false}).limit(1).maybeSingle())
      await read(table('daily_prices').upsert({product_id:pid,effective_date:date,purchase_price_paise:latest?.purchase_price_paise??0,selling_price_paise:paise},{onConflict:'product_id,effective_date'}))
      const weights = [250,500,750,1000,1500,2000].filter(g=>name!=='Mud Crab'||g>=500)
      const variants = await read(table('product_variants').select('id,grams').eq('product_id',pid))
      for(const grams of weights.filter(g=>!variants.some(v=>v.grams===g))) {
        await read(table('product_variants').insert({product_id:pid,grams,selling_price_paise:paise,purchase_price_paise:0,available_quantity_grams:0,active:true}))
      }
      await read(table('product_variants').update({selling_price_paise:paise}).eq('product_id',pid))
      const obsolete = variants.filter(v=>!weights.includes(v.grams)).map(v=>v.id)
      if(obsolete.length) await read(table('product_variants').update({active:false}).in('id',obsolete))
      const codes = name.endsWith('Prawn') ? ['whole_prawn','prawn_cleaned','prawn_deveined','prawn_shell_removed'] :
        name==='Mud Crab' ? ['whole_crab','crab_cleaned'] : ['whole','cleaned_whole']
      if(large.has(name)) codes.push('bengali_curry_cut','steak_cut','head_piece')
      if(name==='Bhetki') codes.push('boneless_fillet')
      const ids = codes.map(code=>options.find(p=>p.code===code).id)
      await read(table('product_preparation_options').upsert(ids.map(id=>({product_id:pid,preparation_option_id:id})),{onConflict:'product_id,preparation_option_id',ignoreDuplicates:true}))
      await read(table('product_preparation_options').delete().eq('product_id',pid).not('preparation_option_id','in','('+ids.join(',')+')'))
      metadata[pid] = {...metadata[pid],archived:false,bestSeller:false,newArrival:false,extraCategoryIds:[category.id],galleryPaths:[],regularPricePaise:paise}
    }
  }
  if(new Set(keep).size!==20) throw Error('Launch identity mismatch')
  const archive = existing.filter(p=>!keep.includes(p.id))
  if(archive.length) await read(table('products').update({active:false,archived:true,featured:false}).in('id',archive.map(p=>p.id)))
  await read(table('categories').update({active:false,archived:true}).not('id','in','('+categories.join(',')+')'))
  await save('product_metadata',metadata)
  if(combos.some(c=>c.active)) await save('combo_packs',combos.map(c=>({...c,active:false,featured:false})))
  const active = await read(table('products').select('id,slug').eq('active',true).eq('archived',false))
  if(active.length!==20 || active.some(p=>!keep.includes(p.id))) throw Error('Launch validation failed')
  await save(marker,{date,products:keep,archived:archive.map(p=>p.id)})
  console.log(JSON.stringify({active:active.map(p=>p.slug),archived:archive.map(p=>p.slug)}))
}
await run()
