import { Link } from 'react-router'

export default function NotFoundPage() {
  return (
    <div className="mm-message">
      <h1 className="h2">Page not found</h1>
      <p className="mut">This page doesn’t exist in MetaMate.</p>
      <Link to="/" className="btn">
        Go to MetaMate
      </Link>
    </div>
  )
}
