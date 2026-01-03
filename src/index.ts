import { Hono } from 'hono'
import { createClient } from '@supabase/supabase-js';

const app = new Hono()

const welcomeStrings = [
  'Hello Hono!',
  'To learn more about Hono on Vercel, visit https://vercel.com/docs/frameworks/backend/hono'
]

app.get('/', (c) => {
  return c.text(welcomeStrings.join('\n\n'))
})

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_ANON_KEY in environment variables');
}

const supabase = createClient(supabaseUrl, supabaseKey);

// Get all MCQ sets
app.get('/mcqsets', async (c) => {
  try {
    const { data, error } = await supabase
      .from('mcqsets')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      return c.json({ error: error.message }, 500)
    }

    return c.json({ data })
  } catch (err) {
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// Get specific MCQ set by ID with questions
app.get('/mcqsets/:id', async (c) => {
  try {
    const id = c.req.param('id')

    // Fetch the MCQ set with its questions and MCQ details
    const { data: mcqset, error: mcqsetError } = await supabase
      .from('mcqsets')
      .select(`
        *,
        mcqset_questions (
          order_index,
          mcqs (
            id,
            topic,
            question,
            subject,
            options,
            correct_answer,
            explanation,
            grade_level,
            difficulty
          )
        )
      `)
      .eq('id', id)
      .single()

    if (mcqsetError) {
      if (mcqsetError.code === 'PGRST116') {
        return c.json({ error: 'MCQ set not found' }, 404)
      }
      return c.json({ error: mcqsetError.message }, 500)
    }

    // Sort questions by order_index
    if (mcqset.mcqset_questions) {
      mcqset.mcqset_questions.sort((a: any, b: any) => a.order_index - b.order_index)
    }

    return c.json({ data: mcqset })
  } catch (err) {
    return c.json({ error: 'Internal server error' }, 500)
  }
})

export default app
