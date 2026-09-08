import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { EMBLEM, NAV_ITEMS } from '../data'

function getNavClassName({ isActive }) {
  return `nav-btn ${isActive ? 'active' : ''}`
}

export default function SiteLayout() {
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
    setMenuOpen(false)
  }, [location.pathname])

  return (
    <div className="page">
      <header className="hud-topbar">
        <NavLink className="brand" to="/">
          <img className="brand-emblem" src={EMBLEM} alt="AIU" />
          <span className="brand-text">
            <b>AIU</b>
            <i>人工智能协会</i>
          </span>
        </NavLink>

        <nav className="hud-nav" aria-label="主导航">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              className={getNavClassName}
              end={item.end}
              to={item.to}
            >
              {item.label}
            </NavLink>
          ))}
          <NavLink className="nav-btn nav-btn-cta" to="/register">
            立即报名
          </NavLink>
        </nav>

        <button
          type="button"
          className="nav-toggle"
          aria-label={menuOpen ? '关闭菜单' : '打开菜单'}
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span className="nav-toggle-bar" />
          <span className="nav-toggle-bar" />
          <span className="nav-toggle-bar" />
        </button>
      </header>

      <nav
        id="mobile-menu"
        className={`hud-nav-mobile${menuOpen ? ' is-open' : ''}`}
        aria-label="移动端导航"
      >
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            className={getNavClassName}
            end={item.end}
            to={item.to}
            onClick={() => setMenuOpen(false)}
          >
            {item.label}
          </NavLink>
        ))}
        <NavLink
          className="nav-btn nav-btn-cta"
          to="/register"
          onClick={() => setMenuOpen(false)}
        >
          立即报名
        </NavLink>
      </nav>

      <div className="page-main">
        <Outlet />
      </div>
    </div>
  )
}
