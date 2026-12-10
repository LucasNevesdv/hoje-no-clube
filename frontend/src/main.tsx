import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

function App() {
  return (
    <main className="welcome">
      <div className="welcome__mark" aria-hidden="true">
        GF
      </div>
      <p className="welcome__eyebrow">Projeto em preparação</p>
      <h1>Gestor de Futebol</h1>
      <p className="welcome__description">
        Esta é a estrutura inicial do projeto. As funcionalidades de gestão
        ainda estão em desenvolvimento.
      </p>
    </main>
  );
}

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Elemento raiz da aplicação não encontrado.");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>
);
