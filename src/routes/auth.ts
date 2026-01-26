import { Hono } from 'hono';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_ANON_KEY in environment variables');
}

const supabase = createClient(supabaseUrl, supabaseKey);

const auth = new Hono();

// Sign up with email and password
auth.post('/signup', async (c) => {
  try {
    const body = await c.req.json();
    const { email, password } = body;

    if (!email || !password) {
      return c.json({ error: 'Email and password are required' }, 400);
    }

    if (password.length < 6) {
      return c.json({ error: 'Password must be at least 6 characters' }, 400);
    }

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
    });

    if (error) {
      console.error('Error signing up:', error);
      return c.json({ error: error.message }, 400);
    }

    return c.json({
      data: {
        user: data.user,
        session: data.session,
      },
      message: 'Sign up successful. Please check your email to verify your account.',
    }, 201);
  } catch (err) {
    console.error('Error in signup endpoint:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Sign in with email and password
auth.post('/login', async (c) => {
  try {
    const body = await c.req.json();
    const { email, password } = body;

    if (!email || !password) {
      return c.json({ error: 'Email and password are required' }, 400);
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      console.error('Error signing in:', error);
      return c.json({ error: error.message }, 401);
    }

    return c.json({
      data: {
        user: data.user,
        session: data.session,
      },
    });
  } catch (err) {
    console.error('Error in login endpoint:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Sign out
auth.post('/logout', async (c) => {
  try {
    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error('Error signing out:', error);
      return c.json({ error: error.message }, 400);
    }

    return c.json({ message: 'Signed out successfully' });
  } catch (err) {
    console.error('Error in logout endpoint:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Sign in with Google ID token
auth.post('/google', async (c) => {
  try {
    const body = await c.req.json();
    const { idToken } = body;

    if (!idToken) {
      return c.json({ error: 'ID token is required' }, 400);
    }

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: idToken,
    });

    if (error) {
      console.error('Error signing in with Google:', error);
      return c.json({ error: error.message }, 401);
    }

    return c.json({
      data: {
        user: data.user,
        session: data.session,
      },
    });
  } catch (err) {
    console.error('Error in Google sign in endpoint:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Sign in anonymously (guest mode)
auth.post('/guest', async (c) => {
  try {
    const { data, error } = await supabase.auth.signInAnonymously();

    if (error) {
      console.error('Error signing in anonymously:', error);
      return c.json({ error: error.message }, 401);
    }

    return c.json({
      data: {
        user: data.user,
        session: data.session,
      },
    });
  } catch (err) {
    console.error('Error in guest sign in endpoint:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Initiate Google OAuth sign in (web flow - kept for reference)
auth.get('/google/oauth', async (c) => {
  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${c.req.url.split('/auth')[0]}/auth/google/callback`,
      },
    });

    if (error) {
      console.error('Error initiating Google OAuth:', error);
      return c.json({ error: error.message }, 400);
    }

    return c.json({ url: data.url });
  } catch (err) {
    console.error('Error in Google OAuth endpoint:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Handle Google OAuth callback
auth.get('/google/callback', async (c) => {
  try {
    const code = c.req.query('code');

    if (!code) {
      return c.json({ error: 'No code provided' }, 400);
    }

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error('Error exchanging code for session:', error);
      return c.json({ error: error.message }, 400);
    }

    // Redirect to app with session data or return JSON
    return c.json({
      data: {
        user: data.user,
        session: data.session,
      },
    });
  } catch (err) {
    console.error('Error in Google OAuth callback:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Initiate Facebook OAuth sign in
auth.get('/facebook', async (c) => {
  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'facebook',
      options: {
        redirectTo: `${c.req.url.split('/auth')[0]}/auth/facebook/callback`,
      },
    });

    if (error) {
      console.error('Error initiating Facebook OAuth:', error);
      return c.json({ error: error.message }, 400);
    }

    return c.json({ url: data.url });
  } catch (err) {
    console.error('Error in Facebook OAuth endpoint:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Handle Facebook OAuth callback
auth.get('/facebook/callback', async (c) => {
  try {
    const code = c.req.query('code');

    if (!code) {
      return c.json({ error: 'No code provided' }, 400);
    }

    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      console.error('Error exchanging code for session:', error);
      return c.json({ error: error.message }, 400);
    }

    return c.json({
      data: {
        user: data.user,
        session: data.session,
      },
    });
  } catch (err) {
    console.error('Error in Facebook OAuth callback:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Sign in with Apple ID token
auth.post('/apple', async (c) => {
  try {
    const body = await c.req.json();
    const { idToken } = body;

    if (!idToken) {
      return c.json({ error: 'ID token is required' }, 400);
    }

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: idToken,
    });

    if (error) {
      console.error('Error signing in with Apple:', error);
      return c.json({ error: error.message }, 401);
    }

    return c.json({
      data: {
        user: data.user,
        session: data.session,
      },
    });
  } catch (err) {
    console.error('Error in Apple sign in endpoint:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

// Get current user
auth.get('/user', async (c) => {
  try {
    const authHeader = c.req.header('Authorization');
    
    if (!authHeader) {
      return c.json({ error: 'No authorization header' }, 401);
    }

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error) {
      console.error('Error getting user:', error);
      return c.json({ error: error.message }, 401);
    }

    return c.json({ data: user });
  } catch (err) {
    console.error('Error in get user endpoint:', err);
    return c.json({ error: 'Internal server error' }, 500);
  }
});

export default auth;
