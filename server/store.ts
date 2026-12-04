// Browser-safe error type. No database or backend is shipped.
export class AppError extends Error { status:number; constructor(status:number,message:string){ super(message); this.status=status; } }
