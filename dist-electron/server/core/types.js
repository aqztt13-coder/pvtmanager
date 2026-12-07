export class AppServiceError extends Error {
    statusCode;
    code;
    constructor(message, statusCode = 400, code = 'BAD_REQUEST') {
        super(message);
        this.name = 'AppServiceError';
        this.statusCode = statusCode;
        this.code = code;
    }
}
