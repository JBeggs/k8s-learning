# Kubernetes learning starter

A **Node.js front end** and a **Django API** plus numbered Kubernetes manifests so you can **see** concepts in the browser: multiple Pods and load balancing, ConfigMaps, Secrets, readiness/liveness probes, self-healing restarts, rolling updates, Services, **pod-to-pod Service DNS**, Ingress, and scaling.

```
Browser → Ingress (optional) → Service (k8s-learning-app) → Node Pods
                                      │
                                      │ http://django-api:8000  (Cluster DNS)
                                      ▼
                               Service (django-api) → Django Pods
```

| Piece | Role in this repo |
|-------|-------------------|
| **Pod** | One running copy of a container (Node UI or Django API) |
| **Deployment** | Keeps N Pods, rolling updates, probes |
| **Service** | Stable DNS name; load-balances to ready Pod endpoints |
| **Ingress** | Hostname routing into the cluster (front end only) |
| **ConfigMap** | Banner/UI color, log level, `API_MESSAGE` for Django |
| **Secret** | `DEMO_API_KEY` on Node (app only shows *whether* it is set) |

## Repository layout

```
app/                 Node.js front end (zero npm dependencies)
api/                 Django API (Gunicorn, probes, /api/info)
Dockerfile           Node image (multi-stage, non-root)
api/Dockerfile       Django image (non-root)
docker-compose.yml   Node + API on one Docker network
k8s/                 Numbered manifests + kustomization.yaml
scripts/             Manifest validation helper
```

## Prerequisites

- [Docker](https://docs.docker.com/get-docker/)
- **One** local Kubernetes option:
  - [kind](https://kind.sigs.k8s.io/)
  - [minikube](https://minikube.sigs.k8s.io/)
  - Docker Desktop → Settings → Kubernetes → Enable
- `kubectl` aligned with your cluster version

## Local cluster setup (pick one)

### kind

```bash
kind create cluster --name k8s-learning
kubectl cluster-info --context kind-k8s-learning
```

To use Ingress, install [ingress-nginx](https://kubernetes.github.io/ingress-nginx/user-guide/kind/) and map ports 80/443 in your kind config.

### minikube

```bash
minikube start
kubectl cluster-info
minikube addons enable ingress   # optional, for Lab 2 Ingress path
```

### Docker Desktop Kubernetes

Enable Kubernetes in Docker Desktop settings, then:

```bash
kubectl config use-context docker-desktop
kubectl cluster-info
```

---

## Lab 1 — Build and load the images

From the repo root:

```bash
docker build -t k8s-learning-app:1.0.0 .
docker build -t k8s-learning-api:1.0.0 ./api
```

**kind:**

```bash
kind load docker-image k8s-learning-app:1.0.0 --name k8s-learning
kind load docker-image k8s-learning-api:1.0.0 --name k8s-learning
```

**minikube:**

```bash
minikube image load k8s-learning-app:1.0.0
minikube image load k8s-learning-api:1.0.0
```

**Docker Desktop:** uses the host Docker daemon; both images are visible to the cluster after `docker build`.

**Optional — Docker only (no cluster):**

```bash
docker compose up --build
# open http://localhost:3000
```

## Lab 2 — Deploy and open the app

Optional secret (recommended so the Secret row on the page says “present”):

```bash
cp k8s/02-secret.example.yaml k8s/02-secret.yaml
kubectl apply -f k8s/02-secret.yaml
```

Deploy everything else:

```bash
kubectl apply -k k8s/
kubectl get all -n k8s-learning
```

**Open the UI (choose one):**

```bash
# Simplest — works everywhere
kubectl port-forward -n k8s-learning svc/k8s-learning-app 8080:80
# → http://localhost:8080
```

```bash
# NodePort (manifest uses 30080)
# Docker Desktop / kind with port mapping:
kubectl get svc -n k8s-learning k8s-learning-app-nodeport
# → http://localhost:30080
```

```bash
# Ingress — add to /etc/hosts: 127.0.0.1 k8s-learning.local
# then http://k8s-learning.local (requires ingress-nginx + controller)
```

Watch Pod logs (structured JSON):

```bash
kubectl logs -n k8s-learning -l app.kubernetes.io/name=k8s-learning-app -f
```

## Lab 3 — Load balancing across 3 Pods

```bash
kubectl get pods -n k8s-learning -o wide
```

Refresh the browser many times. The **Pod** field should change between the three Pod names. Each Pod keeps its own **Requests** counter.

## Lab 4 — Self-healing after a crash

1. Note `RESTARTS` for one Pod:

   ```bash
   kubectl get pods -n k8s-learning
   ```

2. Port-forward if needed, open the app, click **Crash this Pod**.
3. Watch the Pod restart:

   ```bash
   kubectl get pods -n k8s-learning -w
   ```

   `RESTARTS` increments and the Pod name stays the same (same Pod object, new container).

## Lab 5 — Readiness probe and traffic

1. Port-forward to a **single** Pod (so you control one instance):

   ```bash
   POD=$(kubectl get pod -n k8s-learning -l app.kubernetes.io/name=k8s-learning-app -o jsonpath='{.items[0].metadata.name}')
   kubectl port-forward -n k8s-learning "pod/$POD" 8080:3000
   ```

2. Click **Toggle readiness** (or `curl -X POST http://localhost:8080/api/toggle-ready`).
3. Check probes:

   ```bash
   kubectl describe pod -n k8s-learning "$POD" | sed -n '/Readiness/,/Conditions/p'
   ```

   `/readyz` returns 503 while not ready; the Service removes this Pod from endpoints so **cluster-wide** traffic skips it (verify with `kubectl get endpoints -n k8s-learning k8s-learning-app -o yaml` while toggling via the Service URL).

## Lab 6 — ConfigMap change and rolling update

**ConfigMap (requires new Pods to pick up env):**

```bash
kubectl edit configmap -n k8s-learning k8s-learning-config
# change BANNER_MESSAGE or ACCENT_COLOR, save
kubectl rollout restart deployment/k8s-learning-app -n k8s-learning
kubectl rollout status deployment/k8s-learning-app -n k8s-learning
```

**App version (rolling update):**

```bash
kubectl set env deployment/k8s-learning-app -n k8s-learning APP_VERSION=1.1.0
kubectl rollout status deployment/k8s-learning-app -n k8s-learning
```

Refresh the page — **App version** should show `1.1.0` as new Pods replace old ones.

**Undo:**

```bash
kubectl rollout undo deployment/k8s-learning-app -n k8s-learning
```

## Lab 7 — Scale and clean up

```bash
kubectl scale deployment/k8s-learning-app -n k8s-learning --replicas=5
kubectl get pods -n k8s-learning
kubectl scale deployment/k8s-learning-app -n k8s-learning --replicas=2
```

HPA (if metrics-server is installed) can change replica count automatically:

```bash
kubectl get hpa -n k8s-learning
```

## Lab 8 — Pod-to-pod networking (Node → Django Service DNS)

The browser only talks to the **Node** Service. Each Node Pod calls the Django API at `http://django-api:8000` (short DNS for `django-api.k8s-learning.svc.cluster.local`).

1. Confirm both Deployments and the internal API Service:

   ```bash
   kubectl get deploy,svc,pods -n k8s-learning -l 'app.kubernetes.io/name in (k8s-learning-app,django-api)'
   ```

2. Open the UI (port-forward if needed). The **Backend API call** card shows which **Django Pod** answered. Click **Call Django API again** many times — the Django Pod name should rotate across the two API replicas.

3. Watch API Pod logs while clicking:

   ```bash
   kubectl logs -n k8s-learning -l app.kubernetes.io/name=django-api -f --prefix
   ```

4. Scale the API tier:

   ```bash
   kubectl scale deployment/django-api -n k8s-learning --replicas=4
   kubectl get pods -n k8s-learning -l app.kubernetes.io/name=django-api
   ```

   Click **Call Django API again** — you should see more distinct Django Pod names over time.

5. Break the backend (no silent fallback on the Node page — you get a plain error):

   ```bash
   kubectl scale deployment/django-api -n k8s-learning --replicas=0
   ```

   Reload or click **Call Django API again** — the card shows **Backend unreachable** with the connection error. Scale back up:

   ```bash
   kubectl scale deployment/django-api -n k8s-learning --replicas=2
   ```

**Teardown:**

```bash
kubectl delete namespace k8s-learning
```

---

## App endpoints

### Node front end (`app/`)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/` | HTML dashboard; server calls Django `/api/info` once per page load |
| GET | `/api/backend-info` | JSON proxy to Django (used by the **Call Django API again** button) |
| GET | `/healthz` | Liveness (always 200 while process runs) |
| GET | `/readyz` | Readiness (503 when toggled unready) |
| POST | `/api/toggle-ready` | Flip readiness for probe demos |
| POST | `/api/crash` | `exit(1)` — Kubernetes restarts the container |

### Django API (`api/`)

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/healthz` | Liveness |
| GET | `/readyz` | Readiness (503 when toggled unready) |
| GET | `/api/info` | JSON: `pod_name`, `node_name`, `app_version`, `request_count`, `server_time`, `message` |

Environment variables:

| Variable | Source |
|----------|--------|
| `POD_NAME`, `POD_NAMESPACE`, `NODE_NAME` | Downward API (Deployments) |
| `BANNER_MESSAGE`, `ACCENT_COLOR`, `LOG_LEVEL`, `API_MESSAGE` | ConfigMap (`envFrom`) |
| `DEMO_API_KEY` | Secret on Node (optional) |
| `APP_VERSION` | Deployment env (change for rollouts) |
| `API_BASE_URL` | Node Deployment — default `http://django-api:8000`; compose uses `http://api:8000` |

## Development and tests

```bash
cd app && npm test
cd ../api && pip install -r requirements.txt && python manage.py test lab
```

Validate manifests:

```bash
./scripts/validate-manifests.sh
```

## License

MIT — use and modify freely for learning.