import { useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, Users } from 'lucide-react';
import { GROUP_LIST, panelPath, groupBasePath, setLastGroupId } from '../lib/groups';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Button } from '../components/ui';

export function GroupSelect() {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen bg-primary flex items-center justify-center p-6">
      <div className="w-full max-w-4xl space-y-8">
        <div className="text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
            <Building2 className="h-7 w-7" />
          </div>
          <h1 className="font-heading text-3xl font-bold text-text">Treme-Terra</h1>
          <p className="text-text-muted">Selecione o grêmio para acessar. Os dados são separados por grêmio.</p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {GROUP_LIST.map((group) => (
            <Card key={group.id} className="border-border/80">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-xl">
                  <Users className="h-5 w-5 text-accent" />
                  {group.name}
                </CardTitle>
                <CardDescription>{group.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-text-muted">{group.unitName}</p>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => { setLastGroupId(group.id); navigate(`${groupBasePath(group.id)}/dashboard`); }}>
                    Entrar
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                  <Button variant="outline" onClick={() => { setLastGroupId(group.id); navigate(panelPath(group.id)); }}>
                    Painel público
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <p className="text-center text-xs text-text-muted">
          Sem login neste momento: a seleção apenas abre o ambiente do grêmio escolhido.
        </p>
      </div>
    </div>
  );
}
