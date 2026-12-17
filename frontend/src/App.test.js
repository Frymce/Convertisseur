import { render, screen } from '@testing-library/react';
import App from './App';

test("affiche le titre et la zone de dépôt", () => {
  render(<App />);

  expect(screen.getByRole('heading', { name: /Convertissez vos images/i })).toBeInTheDocument();
  expect(screen.getByText(/Déposez vos images ici/i)).toBeInTheDocument();
});
