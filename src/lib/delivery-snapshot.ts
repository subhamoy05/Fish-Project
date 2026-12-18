export function snapshotAddress(address: Record<string,string>) {
  return {address_line:[address.house,address.building,address.street].filter(Boolean).join(', '),locality:address.area,pin:address.pin,landmark:address.landmark}
}
