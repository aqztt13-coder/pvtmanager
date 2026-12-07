const PSI_PER_BAR = 14.503773773;
const CC_PER_BBL = 158987.294928;
export function convertPressure(value, from, to) {
    if (value === null || value === undefined || !Number.isFinite(value))
        return null;
    if (from === to)
        return value;
    return from === 'psi' ? value / PSI_PER_BAR : value * PSI_PER_BAR;
}
export function convertTemperature(value, from, to) {
    if (value === null || value === undefined || !Number.isFinite(value))
        return null;
    if (from === to)
        return value;
    return from === 'F' ? ((value - 32) * 5) / 9 : (value * 9) / 5 + 32;
}
export function convertVolume(value, from, to) {
    if (value === null || value === undefined || !Number.isFinite(value))
        return null;
    if (from === to)
        return value;
    return from === 'cc' ? value / CC_PER_BBL : value * CC_PER_BBL;
}
export function convertDensity(value, from, to) {
    if (value === null || value === undefined || !Number.isFinite(value))
        return null;
    if (from === to)
        return value;
    return from === 'g/cc' ? value * 1000 : value / 1000;
}
export function computeCylinderHydroState(expiryIsoDate, alertWindowDays = 30, referenceDate = new Date()) {
    const expiryMs = Date.parse(expiryIsoDate);
    if (!Number.isFinite(expiryMs)) {
        return { hydro_state: 'expired', days_until_expiry: -9999 };
    }
    const refUtcMidnight = Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate());
    const expDate = new Date(expiryMs);
    const expUtcMidnight = Date.UTC(expDate.getUTCFullYear(), expDate.getUTCMonth(), expDate.getUTCDate());
    const days = Math.floor((expUtcMidnight - refUtcMidnight) / (24 * 60 * 60 * 1000));
    if (days < 0) {
        return { hydro_state: 'expired', days_until_expiry: days };
    }
    if (days <= Math.max(1, alertWindowDays)) {
        return { hydro_state: 'expiring_soon', days_until_expiry: days };
    }
    return { hydro_state: 'valid', days_until_expiry: days };
}
