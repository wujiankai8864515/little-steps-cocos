import { TaskScope } from '../../foundation/Tasks';

class HttpFailure extends Error {
    constructor(readonly status: number) { super('更新服务响应 ' + status); }
}

function requestText(scope: TaskScope, url: string, timeout: number): Promise<string> {
    return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        let done = false;
        const finish = (error?: Error) => {
            if (done) return;
            done = true;
            release();
            request.onload = request.onerror = request.ontimeout = request.onabort = null;
            if (error) reject(error);
            else resolve(request.responseText);
        };
        const release = scope.own(() => {
            finish(new Error('更新检查取消'));
            request.abort();
        });
        request.open('GET', url + '?t=' + Date.now(), true);
        request.timeout = timeout;
        request.onload = () => finish(request.status === 200 ? undefined : new HttpFailure(request.status));
        request.onerror = request.onabort = () => finish(new Error('更新网络不可用'));
        request.ontimeout = () => finish(new Error('更新检查超时'));
        request.send();
    });
}

export function discoveryReason(error: unknown): string {
    const message = error instanceof Error ? error.message : '';
    if (/超时|任务超过/.test(message)) return '检查更新超时';
    if (error instanceof HttpFailure) return '更新服务暂不可用';
    return message === '更新网络不可用' ? message : '更新清单无效';
}

/** Only retry transport failures. Parse and verify the response outside this loop. */
export async function discover(lifetime: TaskScope, url: string, status: (text: string) => void,
    fallbackUrl?: string, retry = true): Promise<string> {
    const attempts = retry ? [20000, 40000] : [4000];
    for (const [attempt, timeout] of attempts.entries()) {
        try {
            const text = await lifetime.run(scope => {
                const waiting = setTimeout(() => {
                    if (!scope.cancelled) status(attempt ? '网络较慢，正在重试，请稍候…' : '网络较慢，仍在检查更新…');
                }, 5000);
                scope.own(() => clearTimeout(waiting));
                return requestText(scope, url, timeout);
            }, timeout + 2000);
            lifetime.check();
            return text;
        } catch (error) {
            lifetime.check();
            if (attempt + 1 === attempts.length) throw error;
            if (error instanceof HttpFailure && error.status === 404 && fallbackUrl) {
                url = fallbackUrl;
                status('正在检查跨版本更新…');
            } else {
                if (error instanceof HttpFailure && error.status >= 400 && error.status < 500
                    && error.status !== 408 && error.status !== 429) throw error;
                status(discoveryReason(error) + '，正在重试（1/1）…');
                console.warn('[Update check] retry', error);
                if (discoveryReason(error) !== '检查更新超时') {
                    await lifetime.run(scope => new Promise<void>(resolve => {
                        const timer = setTimeout(resolve, 600);
                        scope.own(() => clearTimeout(timer));
                    }), 3000);
                    lifetime.check();
                }
            }
        }
    }
    throw new Error('更新检查未完成');
}
