import test from 'node:test'
import assert from 'node:assert/strict'
import { buyAgain, portionPaise } from '../src/lib/portion.ts'

test('portion price includes preparation before filtering and multiplying',()=>{
  assert.equal(portionPaise(38000,500),19000)
  assert.equal(portionPaise(38000,500)*2,38000)
  assert.equal(portionPaise(38000,500,{chargeType:'fixed',chargePaise:1000}),20000)
  assert.equal(portionPaise(38000,500,{chargeType:'per_kg',chargePaise:1999}),20000)
})

test('private purchase matches only available fish and checks cut and historical portion price',()=>{
  const orders=[{status:'delivered',items:[{productId:'a',grossGrams:500,preparation:{label:'Whole'},unitPricePaise:17000}]}]
  const product={uuid:'a',slug:'rohu'}
  const options=[{grams:500,cut:'Whole',price:160}]
  assert.equal(buyAgain(orders,[]),undefined)
  assert.equal(buyAgain(orders,[{product,options:[]}]),undefined)
  assert.equal(buyAgain(orders,[{product,options}]).changed,true)
  assert.equal(buyAgain(orders,[{product,options:[{...options[0],cut:'Cleaned'}]}]).repeat,undefined)
  assert.equal(buyAgain([], [{product,options}]),undefined)
  assert.equal(buyAgain([{...orders[0],status:'cancelled'}],[{product,options}]),undefined)
})
