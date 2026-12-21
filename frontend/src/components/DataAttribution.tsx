export const COINGECKO_URL = 'https://www.coingecko.com';

interface DataAttributionProps {
  className?: string;
}

// CoinGecko's API terms ask for "Powered by CoinGecko", legible and linked, wherever its data is shown
export const DataAttribution: React.FC<DataAttributionProps> = ({ className = '' }) => (
  <p className={`text-xs text-gray-500 ${className}`}>
    Market data powered by{' '}
    <a href={COINGECKO_URL} target="_blank" rel="noreferrer" className="underline hover:text-gray-700">
      CoinGecko
    </a>
  </p>
);
