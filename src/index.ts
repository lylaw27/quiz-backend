import { Hono } from 'hono'
import { createClient } from '@supabase/supabase-js';
import { cors } from 'hono/cors';
import auth from './routes/auth.js';

const app = new Hono()

const welcomeStrings = [
  'Hello Hono!',
  'To learn more about Hono on Vercel, visit https://vercel.com/docs/frameworks/backend/hono'
]

app.get('/', (c) => {
  return c.text(welcomeStrings.join('\n\n'))
})

app.use('/*', cors({
  origin: ['http://localhost:8081'], // Specify allowed origins
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'], // Specify allowed methods
  exposeHeaders: ['Content-Type', 'Authorization'], // Specify headers that are safe to expose
  maxAge: 600, // Cache preflight response for 10 minutes
}));

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_ANON_KEY in environment variables');
}

const supabase = createClient(supabaseUrl, supabaseKey);

// Get all MCQ sets
// Get all MCQ sets
app.get('/mcqsets', async (c) => {
  try {
    const { data, error } = await supabase
      .from('mcqsets')
      .select('*, mcqset_questions(count)')
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error fetching MCQ sets:', error)
      return c.json({ error: error.message }, 500)
    }

    // Transform the data to include mcq_count
    const transformedData = data?.map(set => ({
      ...set,
      count: set.mcqset_questions?.[0]?.count || 0,
      mcqset_questions: undefined
    }))

    return c.json({ data: transformedData })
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
            subject:subjects(name),
            options,
            correct_answer,
            explanation,
            grade_level,
            difficulty,
            question_types (
              name
            )
          )
        )
      `)
      .eq('id', id)
      .single()

    if (mcqsetError) {
      if (mcqsetError.code === 'PGRST116') {
        return c.json({ error: 'MCQ set not found' }, 404)
      }
      console.error('Error fetching MCQ set:', mcqsetError)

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

// Get all subjects
app.get('/subjects', async (c) => {
  try {
    const { data, error } = await supabase
      .from('subjects')
      .select('*')
      .order('name', { ascending: true })

    if (error) {
      console.error('Error fetching subjects:', error)
      return c.json({ error: error.message }, 500)
    }

    return c.json({ data })
  } catch (err) {
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// Get MCQ sets by subject ID
app.get('/subjects/:subjectId', async (c) => {
  try {
    const subjectId = c.req.param('subjectId')

    const { data, error } = await supabase
      .from('mcqsets')
      .select('*, mcqset_questions(count)')
      .eq('subject_id', subjectId)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('Error fetching MCQ sets by subject:', error)
      return c.json({ error: error.message }, 500)
    }

    // Transform the data to include mcq_count
    const transformedData = data?.map(set => ({
      ...set,
      count: set.mcqset_questions?.[0]?.count || 0,
      mcqset_questions: undefined
    }))

    return c.json({ data: transformedData })
  } catch (err) {
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// Get unfinished session for a specific MCQ set
app.get('/quiz-sessions/mcqset/:mcqsetId/:userId?', async (c) => {
  try {
    const mcqsetId = c.req.param('mcqsetId')
    const userId = c.req.param('userId')

    let query = supabase
      .from('quiz_sessions')
      .select(`
        *,
        user_answers(
          mcq_id,
          user_answer,
          is_correct,
          time_spent,
          answered_at
        )
      `)
      .eq('mcqset_id', mcqsetId)
      .is('completed_at', null)
      .order('started_at', { ascending: false })
      .limit(1)

    if (userId && userId !== 'null') {
      query = query.eq('user_id', userId)
    } else {
      query = query.is('user_id', null)
    }

    const { data, error } = await query

    if (error) {
      console.error('Error fetching unfinished session:', error)
      return c.json({ error: error.message }, 500)
    }

    return c.json({ data: data?.[0] || null })
  } catch (err) {
    console.error('Error in get session by mcqset endpoint:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// Create a new quiz session
app.post('/quiz-sessions', async (c) => {
  try {
    const body = await c.req.json()
    const { mcqset_id, total_questions, user_id } = body

    if (!mcqset_id || !total_questions) {
      return c.json({ error: 'Missing required fields: mcqset_id, total_questions' }, 400)
    }

    const { data, error } = await supabase
      .from('quiz_sessions')
      .insert({
        mcqset_id,
        user_id: user_id || null,
        total_questions,
        started_at: new Date().toISOString(),
      })
      .select()
      .single()

    if (error) {
      console.error('Error creating quiz session:', error)
      return c.json({ error: error.message }, 500)
    }

    return c.json({ data }, 201)
  } catch (err) {
    console.error('Error in quiz-sessions endpoint:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// Submit a user answer
app.post('/user-answers', async (c) => {
  try {
    const body = await c.req.json()
    const { session_id, mcq_id, user_answer, time_spent } = body

    if (!session_id || !mcq_id || !user_answer) {
      return c.json({ error: 'Missing required fields: session_id, mcq_id, user_answer' }, 400)
    }

    // Get the correct answer for this MCQ
    const { data: mcqData, error: mcqError } = await supabase
      .from('mcqs')
      .select('correct_answer')
      .eq('id', mcq_id)
      .single()

    if (mcqError) {
      console.error('Error fetching MCQ:', mcqError)
      return c.json({ error: 'MCQ not found' }, 404)
    }

    const isCorrect = user_answer.toUpperCase() === mcqData.correct_answer.toUpperCase()

    // Insert the user answer
    const { data, error } = await supabase
      .from('user_answers')
      .insert({
        session_id,
        mcq_id,
        user_answer: user_answer.toUpperCase(),
        is_correct: isCorrect,
        time_spent: time_spent || null,
        answered_at: new Date().toISOString(),
      })
      .select()
      .single()

    if (error) {
      console.error('Error submitting answer:', error)
      return c.json({ error: error.message }, 500)
    }

    return c.json({ data, is_correct: isCorrect }, 201)
  } catch (err) {
    console.error('Error in user-answers endpoint:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// Complete a quiz session
app.patch('/quiz-sessions/:id/complete', async (c) => {
  try {
    const sessionId = c.req.param('id')
    const body = await c.req.json()
    const { time_spent } = body

    // Get count of correct answers for this session
    const { data: answersData, error: answersError } = await supabase
      .from('user_answers')
      .select('is_correct')
      .eq('session_id', sessionId)

    if (answersError) {
      console.error('Error fetching answers:', answersError)
      return c.json({ error: answersError.message }, 500)
    }

    const correctAnswers = answersData.filter(a => a.is_correct).length
    const totalAnswers = answersData.length

    // Get total questions from session
    const { data: sessionData, error: sessionError } = await supabase
      .from('quiz_sessions')
      .select('total_questions')
      .eq('id', sessionId)
      .single()

    if (sessionError) {
      console.error('Error fetching session:', sessionError)
      return c.json({ error: 'Session not found' }, 404)
    }

    const score = sessionData.total_questions > 0 
      ? (correctAnswers / sessionData.total_questions) * 100 
      : 0

    // Update the session
    const { data, error } = await supabase
      .from('quiz_sessions')
      .update({
        completed_at: new Date().toISOString(),
        correct_answers: correctAnswers,
        score: score.toFixed(2),
        time_spent: time_spent || null,
      })
      .eq('id', sessionId)
      .select()
      .single()

    if (error) {
      console.error('Error completing session:', error)
      return c.json({ error: error.message }, 500)
    }

    return c.json({ data })
  } catch (err) {
    console.error('Error in complete session endpoint:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// Save user subject preferences
app.post('/user-subject-preferences', async (c) => {
  try {
    const body = await c.req.json()
    const { user_id, subjects } = body

    if (!subjects || !Array.isArray(subjects)) {
      return c.json({ error: 'Missing or invalid subjects array' }, 400)
    }

    // Delete existing preferences for this user
    if (user_id) {
      const { error: deleteError } = await supabase
        .from('user_subject_preferences')
        .delete()
        .eq('user_id', user_id)

      if (deleteError) {
        console.error('Error deleting old preferences:', deleteError)
      }
    }

    // Insert new preferences
    const preferences = subjects.map((subject, index) => ({
      user_id: user_id || null,
      subject_id: subject.id,
      display_order: index,
      is_enabled: subject.enabled ?? true,
    }))

    const { data, error } = await supabase
      .from('user_subject_preferences')
      .insert(preferences)
      .select()

    if (error) {
      console.error('Error saving preferences:', error)
      return c.json({ error: error.message }, 500)
    }

    return c.json({ data }, 201)
  } catch (err) {
    console.error('Error in user-subject-preferences endpoint:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// Get user subject preferences
app.get('/user-subject-preferences/:userId?', async (c) => {
  try {
    const userId = c.req.param('userId')

    let query = supabase
      .from('user_subject_preferences')
      .select(`
        *,
        subject:subjects(
          id,
          name,
          eng_name,
          description,
          image_url
        )
      `)
      .order('display_order', { ascending: true })

    if (userId && userId !== 'null') {
      query = query.eq('user_id', userId)
    } else {
      query = query.is('user_id', null)
    }

    const { data, error } = await query

    if (error) {
      console.error('Error fetching preferences:', error)
      return c.json({ error: error.message }, 500)
    }

    return c.json({ data })
  } catch (err) {
    console.error('Error in get preferences endpoint:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// Get unfinished quiz sessions for a user
app.get('/quiz-sessions/unfinished/:userId?', async (c) => {
  try {
    const userId = c.req.param('userId')

    let query = supabase
      .from('quiz_sessions')
      .select(`
        *,
        mcqset:mcqsets(
          id,
          topic,
          description,
          subject:subjects(
            id,
            name,
            eng_name
          ),
          mcqset_questions(count)
        ),
        user_answers(count)
      `)
      .is('completed_at', null)
      .order('started_at', { ascending: false })

    if (userId && userId !== 'null') {
      query = query.eq('user_id', userId)
    } else {
      query = query.is('user_id', null)
    }

    const { data, error } = await query

    if (error) {
      console.error('Error fetching unfinished sessions:', error)
      return c.json({ error: error.message }, 500)
    }

    // Transform the data to include progress information
    const transformedData = data?.map(session => ({
      ...session,
      mcqset: {
        ...session.mcqset,
        count: session.mcqset?.mcqset_questions?.[0]?.count || 0,
        mcqset_questions: undefined
      },
      answered_count: session.user_answers?.[0]?.count || 0,
      user_answers: undefined
    }))

    return c.json({ data: transformedData })
  } catch (err) {
    console.error('Error in unfinished sessions endpoint:', err)
    return c.json({ error: 'Internal server error' }, 500)
  }
})

// Mount auth routes
app.route('/auth', auth)

export default app
