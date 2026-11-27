import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { TodayPage } from '../pages/TodayPage';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { destinations } from '../domain/queries';
import { SessionProvider } from '../state/SessionProvider';

function renderToday(url = '/') {
  return render(
    <SessionProvider><MemoryRouter initialEntries={[url]}>
      <Routes><Route path="*" element={<TodayPage />} /></Routes>
    </MemoryRouter></SessionProvider>,
  );
}

describe('Hoje no clube', () => {
  it('shows a loading state before the local scenario is ready', async () => {
    renderToday();
    expect(screen.getByLabelText('Carregando dados do clube')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: /Hoje no clube/i })).toBeInTheDocument();
  });

  it('offers the next opponent and routes the suspension alert to the lineup', async () => {
    renderToday();
    expect(await screen.findByRole('link', { name: /Próxima partida · Corinthians/i })).toHaveAttribute('href', '/partida');
    expect(screen.getByRole('link', { name: /Titular suspenso/ })).toHaveAttribute('href', '/elenco?view=escalacao&player=palmeiras-marlon-freitas');
    expect(screen.getByText(/18 MAR · 2026/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Empréstimos bancários' })).toHaveAttribute('href', '/financeiro?panel=emprestimos');
  });

  it('shows an explicit empty alert state', async () => {
    renderToday('/?estado=sem-alertas');
    expect(await screen.findByText('Nenhum alerta urgente')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('recovers from a local read failure when retry is selected', async () => {
    renderToday('/?estado=erro');
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível ler o cenário');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { name: /Hoje no clube/i })).toBeInTheDocument();
  });

  it('exposes all fifteen destinations from the central navigation model', () => {
    expect(destinations).toHaveLength(15);
    expect(destinations.map((destination) => destination.title)).toContain('Outras competições');
    expect(destinations.map((destination) => destination.title)).toContain('Próxima partida');
  });

  it('replaces a broken player portrait with the generic profile icon', () => {
    const { container } = render(<PlayerAvatar player={{ name: 'Jogador sem retrato', photo: '/bad-image.jpg' }} />);
    const image = container.querySelector('img');
    expect(image).not.toBeNull();
    fireEvent.error(image!);
    expect(screen.getByRole('img', { name: 'Retrato de Jogador sem retrato' })).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });
});
