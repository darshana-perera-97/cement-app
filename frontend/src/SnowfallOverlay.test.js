import { render } from '@testing-library/react';
import SnowfallOverlay from './SnowfallOverlay';
import { isHolidaySeason } from './holidayGreeting';

jest.mock('./holidayGreeting', () => ({
  isHolidaySeason: jest.fn(),
}));

describe('SnowfallOverlay', () => {
  test('renders a click-through overlay during the holiday window', () => {
    isHolidaySeason.mockReturnValue(true);
    const { container } = render(<SnowfallOverlay />);
    const layer = container.querySelector('.snowfall-layer');
    expect(layer).toBeInTheDocument();
    expect(layer).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelectorAll('.snowflake').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.snowflake svg').length).toBeGreaterThan(0);
  });

  test('stays hidden after 2 January', () => {
    isHolidaySeason.mockReturnValue(false);
    const { container } = render(<SnowfallOverlay />);
    expect(container.querySelector('.snowfall-layer')).not.toBeInTheDocument();
  });
});
