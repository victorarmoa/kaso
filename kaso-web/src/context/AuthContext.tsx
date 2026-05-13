import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

interface User {
    id: string;
    email: string;
    role: string;
}

interface AuthContextType {
    user: User | null;
    token: string | null;
    login: (email: string, pass: string) => Promise<void>;
    logout: () => void;
    isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
    const apiBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3010';

    const fetchMe = async (accessToken: string): Promise<User> => {
        const res = await fetch(`${apiBaseUrl}/me`, {
            headers: { Authorization: `Bearer ${accessToken}` },
        });

        if (!res.ok) {
            throw new Error('Unable to fetch profile');
        }

        const data = await res.json();
        return {
            id: data.userId,
            email: data.email,
            role: data.role,
        };
    };

    useEffect(() => {
        if (token) {
            fetchMe(token)
                .then((profile) => setUser(profile))
                .catch(() => {
                    setToken(null);
                    setUser(null);
                    localStorage.removeItem('token');
                });
        }
    }, [token]);

    const login = async (email: string, pass: string) => {
        const res = await fetch(`${apiBaseUrl}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password: pass }), // Nota: API espera "password"
        });

        if (!res.ok) throw new Error('Login failed');

        const data = await res.json();
        const accessToken = data.access_token;

        setToken(accessToken);
        localStorage.setItem('token', accessToken);
        const profile = await fetchMe(accessToken);
        setUser(profile);
    };

    const logout = () => {
        setToken(null);
        setUser(null);
        localStorage.removeItem('token');
    };

    return (
        <AuthContext.Provider value={{ user, token, login, logout, isAuthenticated: !!token }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
