import { lazy, ReactNode, Suspense, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { ApolloClient, ApolloProvider, NormalizedCacheObject } from '@apollo/client';
import { Provider } from 'react-redux';
import { HelmetProvider, HelmetServerState } from 'react-helmet-async';
import { Header } from './components/Header';
import { Dashboard } from './pages/Dashboard';
import { CryptoDetail } from './pages/CryptoDetail';
import { Markets } from './pages/Markets';
import { Portfolios } from './pages/Portfolios';
import { MyPortfolio } from './pages/MyPortfolio';
import { Ask } from './pages/Ask';
import { About } from './pages/About';
import { Help } from './pages/Help';
import { Research } from './pages/Research';
import { ResearchPost } from './pages/ResearchPost';
import { Login } from './pages/Login';
import { SignUp } from './pages/SignUp';
import { ForgotPassword } from './pages/ForgotPassword';
import { LoadingSpinner } from './components/LoadingSpinner';
import NotificationToast from './components/NotificationToast';
import { Disclaimer } from './components/Disclaimer';
import { DataAttribution } from './components/DataAttribution';
import { apolloClient } from './services/apollo';
import { store } from './store';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { configureAmplify } from './services/amplifyConfig';
import { posthog } from './services/posthog';

// KaTeX is only needed on the Methodology page, so it loads with that page
const Methodology = lazy(() => import('./pages/Methodology'));

// Initialize Amplify
configureAmplify();

function PageViewTracker() {
  const location = useLocation();

  useEffect(() => {
    // Track page views on route change
    if (posthog) {
      posthog.capture('$pageview');
    }
  }, [location]);

  return null;
}

interface AppProvidersProps {
  children: ReactNode;
  client?: ApolloClient<NormalizedCacheObject>;
  helmetContext?: { helmet?: HelmetServerState };
}

// The prerender renders the same tree with its own router, Apollo client and Helmet context
export function AppProviders({ children, client = apolloClient, helmetContext }: AppProvidersProps) {
  return (
    <HelmetProvider context={helmetContext}>
      <ApolloProvider client={client}>
        <Provider store={store}>
          <AuthProvider>
            <NotificationProvider>{children}</NotificationProvider>
          </AuthProvider>
        </Provider>
      </ApolloProvider>
    </HelmetProvider>
  );
}

export function AppLayout() {
  return (
    <>
      <PageViewTracker />
      <div className="min-h-screen bg-gray-50">
        <Header />
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/markets" element={<Markets />} />
            <Route path="/portfolio" element={<MyPortfolio />} />
            <Route path="/portfolios" element={<Portfolios />} />
            <Route path="/ask" element={<Ask />} />
            <Route path="/about" element={<About />} />
            <Route path="/help" element={<Help />} />
            <Route
              path="/methodology"
              element={
                <Suspense fallback={<LoadingSpinner />}>
                  <Methodology />
                </Suspense>
              }
            />
            <Route path="/research" element={<Research />} />
            <Route path="/research/:slug" element={<ResearchPost />} />
            <Route path="/crypto/:symbol" element={<CryptoDetail />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
          </Routes>
        </main>
        <footer className="border-t border-gray-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <Disclaimer />
            <DataAttribution className="mt-2" />
            <p className="mt-2 text-xs text-gray-500">
              Built by{' '}
              <a href="https://moretosay.org" target="_blank" rel="noopener" className="underline hover:text-gray-700">
                More to Say
              </a>
            </p>
          </div>
        </footer>
      </div>
      <NotificationToast />
    </>
  );
}

function App() {
  return (
    <AppProviders>
      <Router>
        <AppLayout />
      </Router>
    </AppProviders>
  );
}

export default App;
