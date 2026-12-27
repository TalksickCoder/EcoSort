// Sort only when the visual object has an unambiguous material rule.
export const streams = {
  dry:['Dry recycling','recycle'], wet:['Compost','leaf'], other:['Residual waste','bin'],
  special:['Separate collection','box'], review:['Check material','help']
}
const rules = [
  ['Plastic bottle','dry',false,'Empty the bottle. Keep it dry and check which plastics your collector accepts.','plastic water bottle','a clear PET drink bottle with a screw cap'],
  ['Aluminium can','dry',false,'Empty the can and rinse out any drink residue. Keep it with clean metal packaging.','aluminum drink can','a cylindrical metal soda can with a pull tab'],
  ['Banana peel','wet',true,'Remove any stickers. Put the peel in a compost bin or your food waste collection.','banana peel','the discarded skin of a banana'],
  ['Cardboard box','dry',true,'Remove packing material and flatten the box. Only recycle clean, dry cardboard.','cardboard box','brown corrugated cardboard packaging'],
  ['Glass container','dry',false,'Empty the jar or bottle. Use container glass collection where available.','glass bottle or glass jar','a glass beverage bottle or glass food jar'],
  ['Paper','dry',true,'Keep plain paper dry. Remove plastic covers and separate heavily soiled sheets.','paper or newspaper','sheets of ordinary paper or newsprint'],
  ['Fruit scraps','wet',true,'Separate fruit skins and cores from stickers or packaging.','fruit scraps','discarded fruit, peels or apple cores'],
  ['Vegetable scraps','wet',true,'Collect vegetable trimmings with food scraps or add them to compost.','vegetable scraps','raw vegetables and vegetable peelings'],
  ['Cooked food','wet',true,'Use a food waste service that takes cooked leftovers. Check before adding them to home compost.','leftover food','cooked food scraps'],
  ['Garden waste','wet',true,'Use a garden waste service or compost untreated plant material.','fallen leaves','a pile of dry leaves or cut grass'],
  ['Food tin','dry',false,'Empty and rinse the tin before placing it with accepted metal packaging.','tin can','an open steel food can'],
  ['Snack wrapper','other',false,'Check for a wrapper take-back programme. Mixed layers usually cannot go with rigid plastic.','snack wrapper','a shiny bag of chips or a candy packet'],
  ['Plastic bag','special',false,'Reuse if possible. Check for film collection, as most mixed recycling excludes bags.','plastic bag','a thin plastic shopping bag or film'],
  ['Plastic container','special',false,'Check the resin mark and local rules. Keep food residue out of dry recycling.','plastic container','a rigid plastic tub or plastic food box'],
  ['Thermocol','special',false,'Look for local foam packaging collection before using residual waste.','styrofoam packaging','a white expanded polystyrene tray or block'],
  ['Used tissue','other',true,'Keep used tissues out of clean paper recycling. Follow local sanitary waste rules.','tissue paper','a crumpled paper napkin or used tissue'],
  ['Battery','special',false,'Use a designated battery collection point. Keep batteries out of ordinary recycling.','battery','a loose cylindrical household battery or coin cell'],
  ['Electronic waste','special',false,'Take the device to an authorised e-waste collection point.','electronic device','a mobile phone, old computer or circuit board'],
  ['Cable','special',false,'Use a cable or e-waste collection service for covered wires.','electrical cable','a charger or tangled insulated wires'],
  ['Metal scrap','special',false,'Check with a scrap metal collector about recovery.','scrap metal','a metal pipe or piece of metal scrap'],
  ['Ceramic','other',false,'Check local disposal rules for ceramics. Keep them out of glass recycling.','ceramic mug or plate','a porcelain cup or ceramic dish'],
  ['Tyre','special',false,'Use a tyre return or specialist rubber collection service.','rubber tire','a discarded vehicle tyre'],
  ['Disposable cup','review',null,'Check the cup for a plastic lining or a material mark before choosing a collection route.','takeaway cup','a disposable coffee cup'],
  ['Chair','review',null,'A chair may contain wood, metal, plastic or several materials. Choose its material below or check bulky waste collection.','chair','a chair or stool with a seat and legs'],
  ['Furniture','review',null,'Consider reuse or bulky waste collection. Confirm the materials before sorting.','furniture','a table, cupboard or sofa'],
  ['Wood','review',null,'Check for paint, coatings or engineered layers before choosing a wood collection route.','wooden board','a piece of timber or wood offcut'],
  ['Clothing','review',null,'Check the fibre label. Consider donation or textile recovery.','clothes','a garment or textile fabric'],
  ['Shoes','review',null,'Shoes often combine several materials. Check footwear collection or reuse.','shoe','a sandal, sneaker or boot'],
  ['Book','review',null,'Check the cover, binding and coatings before choosing paper recycling.','book','a bound notebook or book'],
  ['Drink carton','special',false,'Use a carton collection service where available. These packs often mix paper, foil and plastic.','juice carton','a laminated milk or juice carton'],
  ['Untreated wood','special',true,'Use a wood recovery service for unpainted, untreated wood.'],
  ['Mixed furniture','special',false,'Repair, donate or arrange bulky waste collection.'],
  ['Synthetic textile','special',false,'Look for a local donation or textile collection service.'],
  ['Rigid plastic','special',false,'Confirm the resin type and check local recycling or bulky waste collection.'],
  ['Unidentified item','review',null,'Select the material if you know it, or try a tighter crop.']
]
export const materials=rules.map(([name,stream,bio,tip,query,check],id)=>({id,name,stream,bio,tip,query,check}))
export const unknown=materials.length-1
export const classes=materials.filter(x=>x.query)
export const reject=[
 ['person or animal','a person, face or animal'],
 ['background','a wall, floor, table surface or empty landscape'],
 ['mixed pile','a pile of many different objects'],
 ['unrecognisable object','a blurry or unrelated object']
]
export const queries=[...classes.map(m=>m.query),'bottle','can','mobile phone','computer keyboard','apple','banana','jar','plastic wrapper','carton','drinking cup','chair or stool','person','dog','cat']
export const aliases={'bottle':[0,4],'can':[1,10],'mobile phone':[17],'computer keyboard':[17],apple:[6],banana:[2,6],jar:[4],'plastic wrapper':[11],carton:[3,29],'drinking cup':[20,22],'chair or stool':[23]}
export const prompts=[0,1].map(k=>[...classes.map(m=>k?m.check:m.query),...reject.map(pair=>pair[k])])
export function lookup(label){
  return aliases[label]??classes.filter(x=>x.query===label).map(x=>x.id)
}
export function sampleItems(){
  return [
    [0,[.065,.054,.474,.46]], [1,[.556,.04,.89,.474]],
    [2,[.03,.416,.462,.94]], [3,[.505,.47,.927,.95]]
  ].map(([id,box])=>({id,box,method:'Example',options:[]}))
}
