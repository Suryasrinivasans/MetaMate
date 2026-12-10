import { Route, Routes } from 'react-router'
import LandingPage from '@/pages/LandingPage'

/**
 * Application routes. Shared file: coordinate edits with the other developer.
 * Add one route per page in src/pages as each page is implemented.
 */
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
    </Routes>
  )
}
