// acum 5 min, acum 3 ore, acum 2 zile
export function formatTimeAgo(iso: string, now: Date = new Date()): string {
    const minutes = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
    if (minutes < 1) {
        return 'chiar acum';
    }
    if (minutes < 60) {
        return `acum ${minutes} min`;
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
        return hours === 1 ? 'acum o ora' : `acum ${hours} ore`;
    }
    const days = Math.floor(hours / 24);
    return days === 1 ? 'acum o zi' : `acum ${days} zile`;
}