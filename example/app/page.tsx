import { Demo } from "./demo";

// A Server Component without any text of its own. Translated UI lives in Client Components,
// because only the browser knows the chosen language and can re-render when it changes.
export default function Page() {
  return (
    <main>
      <Demo />
    </main>
  );
}
