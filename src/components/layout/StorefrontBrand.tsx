import { Link } from '../shared/Link'

export function StorefrontBrand() {
  return (
    <Link to="/" className="brand">
      <img src="/rojfresh.svg" width={218} height={58} alt="RojFresh home. Order Today. Fresh Tomorrow." />
    </Link>
  )
}
