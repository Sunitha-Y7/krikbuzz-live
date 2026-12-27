import type { ServerWsMessage } from '../shared/types.ts';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export interface MatchStreamOptions {
  matchId: string;
  getLastSeq: () => number;
  onMessage: (msg: ServerWsMessage) => void;
  onStatusChange: (status: ConnectionState) => void;
}

const PING_INTERVAL_MS = 25_000;
const PONG_TIMEOUT_MS = 10_000;

/**
 * Real-time match event stream adapter.
 * Connects to /ws?matchId=<id>&since=<seq>.
 * Sends heartbeat pings and forces a reconnect if no pong arrives within timeout.
 */
export class MatchStreamClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private waitingForPong = false;
  private attempts = 0;
  private disposed = false;
  private readonly opts: MatchStreamOptions;

  constructor(opts: MatchStreamOptions) {
    this.opts = opts;
  }

  public connect(): void {
    if (this.disposed) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.opts.onStatusChange('offline');
      return;
    }

    this.cleanupSocket();
    this.opts.onStatusChange(this.attempts === 0 ? 'connecting' : 'reconnecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const since = this.opts.getLastSeq();
    const url = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(
      this.opts.matchId
    )}&since=${since}`;

    try {
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.attempts = 0;
        this.waitingForPong = false;
        this.opts.onStatusChange('connected');
        this.pingTimer = setInterval(() => {
          if (ws.readyState !== WebSocket.OPEN) return;
          if (this.waitingForPong) {
            this.forceReconnect(ws);
            return;
          }
          this.waitingForPong = true;
          try {
            ws.send(JSON.stringify({ type: 'ping' }));
          } catch {
            this.forceReconnect(ws);
            return;
          }
          if (this.pongTimeoutTimer) clearTimeout(this.pongTimeoutTimer);
          this.pongTimeoutTimer = setTimeout(() => {
            if (this.waitingForPong && this.ws === ws) {
              this.forceReconnect(ws);
            }
          }, PONG_TIMEOUT_MS);
        }, PING_INTERVAL_MS);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data as string) as ServerWsMessage | { type: 'pong'; ts?: number };
          if (parsed.type === 'pong') {
            this.waitingForPong = false;
            if (this.pongTimeoutTimer) {
              clearTimeout(this.pongTimeoutTimer);
              this.pongTimeoutTimer = null;
            }
            return;
          }
          this.opts.onMessage(parsed);
        } catch {
          // Ignore malformed payloads
        }
      };

      ws.onclose = () => {
        this.cleanupTimers();
        if (!this.disposed) {
          this.scheduleReconnect();
        }
      };

      ws.onerror = () => {
        // Error will be followed by onclose
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  public requestSync(): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'sync', since: this.opts.getLastSeq() }));
    } else if (!this.disposed) {
      this.connect();
    }
  }

  public disconnect(): void {
    this.disposed = true;
    this.cleanupSocket();
    this.cleanupTimers();
  }

  private forceReconnect(ws: WebSocket): void {
    this.waitingForPong = false;
    this.cleanupTimers();
    if (this.ws === ws) {
      try {
        ws.close();
      } catch {
        this.scheduleReconnect();
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.disposed) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.opts.onStatusChange('offline');
      return;
    }
    this.opts.onStatusChange('reconnecting');
    const delay = Math.min(8000, 800 * Math.pow(1.6, this.attempts));
    this.attempts += 1;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  private cleanupTimers(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.pongTimeoutTimer) {
      clearTimeout(this.pongTimeoutTimer);
      this.pongTimeoutTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.waitingForPong = false;
  }

  private cleanupSocket(): void {
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onclose = null;
      this.ws.onerror = null;
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.cleanupTimers();
  }
}
