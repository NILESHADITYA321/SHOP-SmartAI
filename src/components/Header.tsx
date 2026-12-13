import { useAuth } from '../context/AuthContext.tsx';

export type AppView = 'discover' | 'compare' | 'watchlist' | 'basket' | 'advisor' | 'admin';

interface HeaderProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  compareCount: number;
  watchlistCount: number;
  basketCount: number;
  unreadNotifications: number;
}

export function Header({
  activeView,
  onNavigate,
  compareCount,
  watchlistCount,
  basketCount,
  unreadNotifications,
}: HeaderProps) {
  const { user, isAdmin, signInWithGoogle, signOutUser } = useAuth();

  const navItems: { id: AppView; label: string }[] = [
    { id: 'discover', label: 'Discover' },
    { id: 'compare', label: compareCount > 0 ? `Compare (${compareCount})` : 'Compare' },
    {
      id: 'watchlist',
      label:
        unreadNotifications > 0
          ? `Watchlist (${watchlistCount || unreadNotifications})`
          : watchlistCount > 0
            ? `Watchlist (${watchlistCount})`
            : 'Watchlist',
    },
    { id: 'basket', label: basketCount > 0 ? `Basket (${basketCount})` : 'Basket' },
    { id: 'advisor', label: isAdmin ? 'AI Advisor' : 'AI Advisor' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('discover')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          ShopSmart AI
        </button>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isActive
                    ? 'text-slate-900 border-slate-900'
                    : 'text-slate-600 border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                activeView === 'admin'
                  ? 'text-slate-900 border-slate-900'
                  : 'text-slate-600 border-transparent hover:text-slate-900'
              }`}
            >
              Admin
            </button>
          )}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => signOutUser()}
              title={`Signed in as ${user.email}`}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Sign out
            </button>
          ) : (
            <button
              type="button"
              onClick={() => signInWithGoogle()}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              Sign in
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile nav bar */}
      <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto">
        {navItems.map((item) => {
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 ${
                isActive ? 'text-slate-900 underline underline-offset-4' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
        {isAdmin && (
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className={`text-xs font-medium whitespace-nowrap shrink-0 py-1 ${
              activeView === 'admin' ? 'text-slate-900 underline underline-offset-4' : 'text-slate-600'
            }`}
          >
            Admin
          </button>
        )}
      </div>
    </header>
  );
}
