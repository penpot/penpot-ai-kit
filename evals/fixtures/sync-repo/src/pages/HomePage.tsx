import { Button } from "../components/Button";
import { Card } from "../components/Card";

/** An app page: outside the design-system scope, must not be listed as a "code only" component. */
export function HomePage() {
  return (
    <main>
      <Card title="Welcome">
        <Button>Start</Button>
      </Card>
    </main>
  );
}
