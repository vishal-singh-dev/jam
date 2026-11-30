/**
 * Lightweight HTML5 History Router for the whiteboard application.
 * Supports path patterns (/boards/:boardId), URL query parsing, and programmatic navigation.
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  ReactNode,
} from 'react';

export interface Location {
  pathname: string;
  search: string;
  hash: string;
}

export interface RouterContextType {
  location: Location;
  navigate: (to: string, options?: { replace?: boolean }) => void;
  params: Record<string, string>;
  setParams: (params: Record<string, string>) => void;
}

const RouterContext = createContext<RouterContextType | null>(null);

export function useRouter(): RouterContextType {
  const context = useContext(RouterContext);
  if (!context) {
    throw new Error('useRouter must be used within a Router');
  }
  return context;
}

export function useNavigate(): (to: string, options?: { replace?: boolean }) => void {
  const { navigate } = useRouter();
  return navigate;
}

export function useLocation(): Location {
  const { location } = useRouter();
  return location;
}

export function useParams<T extends Record<string, string> = Record<string, string>>(): T {
  const { params } = useRouter();
  return params as T;
}

export function useSearchParams(): [URLSearchParams, (params: URLSearchParams | Record<string, string>) => void] {
  const { location, navigate } = useRouter();
  const searchParams = new URLSearchParams(location.search);

  const setSearchParams = useCallback(
    (next: URLSearchParams | Record<string, string>) => {
      const q = next instanceof URLSearchParams ? next.toString() : new URLSearchParams(next).toString();
      navigate(`${location.pathname}${q ? `?${q}` : ''}`);
    },
    [location.pathname, navigate]
  );

  return [searchParams, setSearchParams];
}

export interface RouterProps {
  children: ReactNode;
}

export const Router: React.FC<RouterProps> = ({ children }) => {
  const [location, setLocation] = useState<Location>(() => ({
    pathname: typeof window !== 'undefined' ? window.location.pathname : '/',
    search: typeof window !== 'undefined' ? window.location.search : '',
    hash: typeof window !== 'undefined' ? window.location.hash : '',
  }));
  const [params, setParams] = useState<Record<string, string>>({});

  useEffect(() => {
    const handlePopState = () => {
      setLocation({
        pathname: window.location.pathname,
        search: window.location.search,
        hash: window.location.hash,
      });
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    if (typeof window === 'undefined') return;

    if (options?.replace) {
      window.history.replaceState(null, '', to);
    } else {
      window.history.pushState(null, '', to);
    }

    const url = new URL(to, window.location.origin);
    setLocation({
      pathname: url.pathname,
      search: url.search,
      hash: url.hash,
    });
  }, []);

  return (
    <RouterContext.Provider value={{ location, navigate, params, setParams }}>
      {children}
    </RouterContext.Provider>
  );
};

export interface RouteProps {
  path: string;
  element: ReactNode;
}

function matchPath(pattern: string, pathname: string): { matched: boolean; params: Record<string, string> } {
  if (pattern === pathname) {
    return { matched: true, params: {} };
  }

  const patternParts = pattern.split('/').filter(Boolean);
  const pathParts = pathname.split('/').filter(Boolean);

  if (patternParts.length !== pathParts.length) {
    return { matched: false, params: {} };
  }

  const params: Record<string, string> = {};

  for (let i = 0; i < patternParts.length; i++) {
    const pPart = patternParts[i];
    const actualPart = pathParts[i];

    if (pPart.startsWith(':')) {
      const paramName = pPart.slice(1);
      params[paramName] = actualPart;
    } else if (pPart !== actualPart) {
      return { matched: false, params: {} };
    }
  }

  return { matched: true, params };
}

export interface RoutesProps {
  children: ReactNode;
}

export const Routes: React.FC<RoutesProps> = ({ children }) => {
  const { location, setParams } = useRouter();

  const childArray = React.Children.toArray(children) as React.ReactElement<RouteProps>[];

  let matchedElement: ReactNode = null;
  let matchedParams: Record<string, string> = {};

  for (const child of childArray) {
    if (!React.isValidElement(child)) continue;
    const { path, element } = child.props;

    const { matched, params } = matchPath(path, location.pathname);
    if (matched) {
      matchedElement = element;
      matchedParams = params;
      break;
    }
  }

  useEffect(() => {
    setParams(matchedParams);
  }, [JSON.stringify(matchedParams), setParams]);

  if (!matchedElement) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center p-6">
        <h2 className="text-4xl font-bold text-gray-800 mb-2">404</h2>
        <p className="text-gray-600 mb-4">The requested page does not exist.</p>
        <Link to="/" className="text-blue-600 hover:underline">
          Return Home
        </Link>
      </div>
    );
  }

  return <>{matchedElement}</>;
};

export const Route: React.FC<RouteProps> = () => null;

export interface LinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string;
  replace?: boolean;
}

export const Link: React.FC<LinkProps> = ({ to, replace, onClick, children, ...rest }) => {
  const navigate = useNavigate();

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (onClick) onClick(e);
    if (!e.defaultPrevented && e.button === 0 && !e.metaKey && !e.altKey && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault();
      navigate(to, { replace });
    }
  };

  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
};
