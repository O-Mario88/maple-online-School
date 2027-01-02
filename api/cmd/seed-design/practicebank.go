package main

// What the sample activities and exercises in the design learner's subjects say (practicework.go stores them). It is
// sample content written for Maple's own demonstration, on the topic each subject's card names; it quotes no syllabus.

import "fmt"

// activityIdea is an Activity of Integration, set in a different place each time it is used: %s is the place.
type activityIdea struct {
	title, scenario string
	tasks           []string
	output          string
	// assesses opens the learning outcome of the topic that the work is marked on.
	assesses string
}

// choiceQuestion is a multiple-choice question: the first option is the answer, and is moved when it is stored.
type choiceQuestion struct {
	prompt      string
	options     [4]string
	explanation string
}

type practiceBank struct {
	// outcomes are what a topic of the sample's own teaches, in Maple's words; none for a syllabus's topic, which has its own.
	outcomes  []string
	ideas     []activityIdea
	questions []choiceQuestion
}

// The outcomes the ideas are marked on. Mathematics and Biology follow a syllabus Maple holds, and name one of the topic's
// outcomes by how it opens. English and Geography are on topics of the sample's own, as Maple holds no ordinary Lower
// Secondary syllabus for either, so their outcomes are Maple's wording and never shown as NCDC's.
const (
	quadraticRoots  = "Determine the roots of quadratic equations"
	quadraticGraph  = "Make a table of values for a quadratic function"
	cellGrowth      = "Appreciate that mitosis leads to increase in size"
	persuadeReaders = "Write to persuade a chosen reader, with reasons and evidence."
	explainWeather  = "Use weather records to describe a place's climate and its effect on people."
)

// practicePlaces are where the activities are set.
var practicePlaces = []string{"Mbale", "Gulu", "Mbarara", "Jinja", "Fort Portal", "Arua"}

var practiceBanks = map[string]practiceBank{
	"Mathematics": {ideas: []activityIdea{
		{"Fencing a vegetable plot in %s", "A family in %s has 60 m of fencing for a rectangular vegetable plot beside their home. They want the plot to hold as many plants as possible.",
			[]string{"Write the area of the plot as a quadratic expression in its width.", "Find the width that gives the largest area.", "Draw the plot and explain your answer to the family."}, "A labelled drawing with your working", quadraticGraph},
		{"A path around the school lawn in %s", "A school in %s wants a path of the same width all round a lawn 12 m long and 8 m wide. It has enough paving for 44 square metres.",
			[]string{"Form an equation for the width of the path.", "Solve it and say which answer makes sense.", "Check that the paving is enough."}, "Your working and a sketch of the path", quadraticRoots},
		{"The best price for chapatis in %s", "A stall near the market in %s sells 80 chapatis a day at 500 shillings. For every 50 shillings added to the price it sells 5 fewer.",
			[]string{"Write the day's sales as a quadratic expression.", "Find the price that brings in the most money.", "Advise the stall owner in two sentences."}, "A short note to the stall owner", quadraticGraph},
		{"A throw at the sports day in %s", "At a sports day in %s a ball leaves a learner's hand 2 m above the ground. Its height after t seconds is 2 + 9t − 5t² metres.",
			[]string{"Draw a table and a graph of the height.", "Find when the ball reaches the ground.", "Find its greatest height from your graph."}, "A graph with your answers marked on it", quadraticGraph},
		{"A rainwater channel in %s", "A sheet of metal 80 cm wide is folded to make an open rectangular channel for rainwater at a health centre in %s.",
			[]string{"Write the area of the opening in terms of the height of the sides.", "Find the height that carries the most water.", "Say one other thing the health centre should think about."}, "Your working and a drawing of the channel", quadraticGraph},
		{"Seating for a school concert in %s", "A hall in %s seats 180 people in equal rows. With 3 more seats in each row there would be 3 fewer rows.",
			[]string{"Form a quadratic equation for the number of seats in a row.", "Solve it by factorising.", "Check your answer against the hall."}, "Your equation, its solution and the check", quadraticRoots},
		{"An arch for the school gate in %s", "The arch over a school gate in %s follows the curve y = 4 − x², where x and y are in metres.",
			[]string{"Draw the arch for x from −2 to 2.", "Find how wide it is at a height of 3 m.", "Say whether a van 1.8 m wide and 3 m high can pass."}, "A scale drawing and your decision", quadraticGraph},
	}},
	"Biology": {ideas: []activityIdea{
		{"How a cut heals: a health talk in %s", "A nurse at a health centre in %s asks your class to explain to younger learners how the skin closes after a small cut.",
			[]string{"Say why new cells are needed.", "Draw the stages by which one cell becomes two.", "Write a talk of one minute."}, "A labelled drawing and a one-minute talk", cellGrowth},
		{"Growing root tips for a slide in %s", "A school laboratory in %s wants to show dividing cells to the whole class using onion roots grown in water.",
			[]string{"Explain why the root tip is used.", "List the steps for making the slide safely.", "Draw what you expect to see."}, "A plan with a labelled drawing", cellGrowth},
		{"Banana suckers on a farm in %s", "A farmer in %s plants suckers from her best banana plant and finds that the new plants are just like it.",
			[]string{"Explain the likeness using what you know of cell division.", "Give one benefit and one risk of planting this way.", "Advise the farmer."}, "A page of advice for the farmer", cellGrowth},
		{"A model of the cell cycle for %s", "A science fair in %s has a table for models made from things found at home.",
			[]string{"Choose materials for the cell and its chromosomes.", "Show each stage in order.", "Write a card that explains the model."}, "A model or its photographs, with a card", cellGrowth},
		{"When cells divide without control: a poster for %s", "A community group in %s wants a clear and kind poster about what cancer is.",
			[]string{"Explain how the control of cell division is lost.", "Correct one common mistake people make about cancer.", "Say where a person can get help."}, "A poster", cellGrowth},
		{"Counting dividing cells in %s", "A learner in %s counts 200 cells in a root tip and finds 24 of them dividing.",
			[]string{"Work out the percentage of cells dividing.", "Predict how it would change further from the tip.", "Plan a fair test of your prediction."}, "Your calculation and a plan", cellGrowth},
	}, questions: []choiceQuestion{
		{"What does mitosis produce?", [4]string{"Two cells with the same chromosomes as the parent", "Four cells with half the chromosomes", "One larger cell", "Two cells with different chromosomes"}, "Mitosis makes two genetically identical cells."},
		{"In which stage do the chromosomes line up across the middle of the cell?", [4]string{"Metaphase", "Prophase", "Anaphase", "Telophase"}, "At metaphase the chromosomes lie along the equator of the cell."},
		{"What happens to the DNA before a cell divides?", [4]string{"It is copied", "It is destroyed", "It leaves the cell", "It is halved"}, "Each new cell needs a full copy of the DNA."},
		{"Why does a plant's root tip have many dividing cells?", [4]string{"The root grows from its tip", "It makes food there", "It stores water there", "It has no nucleus"}, "New cells made at the tip lengthen the root."},
		{"A body cell with 46 chromosomes divides by mitosis. How many does each new cell have?", [4]string{"46", "23", "92", "12"}, "Mitosis keeps the number of chromosomes the same."},
		{"Which stage pulls the copies of each chromosome apart?", [4]string{"Anaphase", "Interphase", "Metaphase", "Prophase"}, "Spindle fibres pull the copies to opposite ends at anaphase."},
		{"What is the longest part of the cell cycle?", [4]string{"Interphase", "Metaphase", "Anaphase", "Telophase"}, "The cell grows and copies its DNA during interphase."},
		{"Which process needs mitosis?", [4]string{"Healing a cut", "Digesting food", "Breathing out", "Sending a nerve signal"}, "New cells replace those lost at the cut."},
		{"What forms between two new plant cells but not between animal cells?", [4]string{"A cell plate", "A nucleus", "A membrane", "A spindle"}, "A cell plate becomes the new cell wall."},
		{"Which kind of division makes sex cells?", [4]string{"Meiosis", "Mitosis", "Budding", "Diffusion"}, "Meiosis halves the number of chromosomes."},
		{"What can happen when cells divide without control?", [4]string{"A tumour can form", "The cells stop needing food", "The chromosomes disappear", "The skin heals faster"}, "Uncontrolled division can form a tumour."},
		{"What does a spindle do?", [4]string{"Moves the chromosomes", "Makes energy", "Stores starch", "Copies the DNA"}, "Spindle fibres hold and move the chromosomes."},
	}},
	"English": {outcomes: []string{
		persuadeReaders,
		"Recognise a writer's purpose, a claim, the evidence for it and the argument against it.",
		"Organise an argument in clear paragraphs, with linking words and a call to action.",
		"Use rhetorical questions and groups of three to make an argument stronger.",
		"Choose a formal tone and wording that suit the reader.",
	}, ideas: []activityIdea{
		{"A letter to the town council in %s", "Rubbish is left beside the road to a school in %s. Learners want the council to put bins there.",
			[]string{"List three reasons the council will care about.", "Write the letter with one reason in each paragraph.", "End with exactly what you want done."}, "A letter of about 250 words", persuadeReaders},
		{"A speech on starting school later in %s", "A school in %s is thinking about starting lessons one hour later.",
			[]string{"Choose a side and say it in one sentence.", "Answer the strongest point against you.", "Write and practise a speech of two minutes."}, "Your speech, written or recorded", persuadeReaders},
		{"An advert for a reading club in %s", "The library in %s wants more young people in its Saturday reading club.",
			[]string{"Decide who you are writing for.", "Use a question, a fact and a call to act.", "Lay out the advert on one page."}, "A one-page advert", persuadeReaders},
		{"Two opinions on phones in class in %s", "A newspaper in %s prints two short letters on phones in class, one for and one against.",
			[]string{"Write both letters fairly.", "Underline the evidence in each.", "Say which is stronger and why."}, "Two letters and a short judgement", persuadeReaders},
		{"A review that persuades readers in %s", "A radio station in %s will read out reviews of books that young people should try.",
			[]string{"Choose a book you know well.", "Give two reasons with examples from it.", "End with a line listeners will remember."}, "A review of about 200 words", persuadeReaders},
	}, questions: []choiceQuestion{
		{"What is the main purpose of persuasive writing?", [4]string{"To convince the reader", "To list instructions", "To describe a place", "To tell a joke"}, "Persuasive writing tries to change what the reader thinks or does."},
		{"Which sentence states a claim?", [4]string{"Our school should plant more trees.", "Trees have leaves.", "How many trees are there?", "The tree fell on Monday."}, "A claim is an opinion the writer will defend."},
		{"Which of these is evidence?", [4]string{"Eight in ten learners walk more than a kilometre", "Walking is terrible", "Everybody knows it", "We must act"}, "Evidence is a fact that can be checked."},
		{"What is a counter-argument?", [4]string{"A point against your view", "Your strongest point", "The title", "A repeated word"}, "Answering a point against you makes your own case stronger."},
		{"Which linking word shows contrast?", [4]string{"However", "Therefore", "Also", "Firstly"}, "'However' turns to a different view."},
		{"'Do we want our children to fall ill?' is an example of what?", [4]string{"A rhetorical question", "A statistic", "A counter-argument", "A greeting"}, "The writer asks it for effect and expects no answer."},
		{"Where does the call to action usually come?", [4]string{"At the end", "In the title", "In the address", "In the middle of a quotation"}, "The ending tells the reader what to do."},
		{"Which opening is best for a letter to a head teacher?", [4]string{"I am writing to ask you to consider", "Hey, listen up", "You never listen", "Once upon a time"}, "A formal letter is polite and states its purpose at once."},
		{"Which phrase signals a result?", [4]string{"As a result", "On the other hand", "For example", "In spite of"}, "'As a result' introduces a consequence."},
		{"What makes a paragraph clear?", [4]string{"It keeps to one main point", "It has no full stops", "It repeats the title", "It lists every idea at once"}, "One point in each paragraph helps the reader follow."},
		{"Which sentence is the most formal?", [4]string{"We request that you repair the road.", "Fix the road now!", "That road is a mess, right?", "Roads, eh?"}, "Formal writing is polite and complete."},
		{"Which group of words uses the rule of three?", [4]string{"Safer, cleaner and healthier", "Very, very clean", "Clean", "Not only clean"}, "Three related words together are easy to remember."},
	}},
	"Geography": {outcomes: []string{
		explainWeather,
		"Tell weather from climate, and read a climate graph.",
		"Choose, place and read the instruments that measure the weather.",
		"Explain how height, distance from the Equator and large lakes affect temperature and rainfall.",
		"Explain how rain forms, and recognise the clouds that bring it.",
	}, ideas: []activityIdea{
		{"A week of weather records in %s", "A school in %s is setting up a simple weather station with a thermometer and a rain gauge.",
			[]string{"Choose a good place for each instrument and say why.", "Record the weather twice a day for a week.", "Draw a graph and describe the pattern."}, "A table, a graph and a paragraph", explainWeather},
		{"When to plant beans in %s", "A farmer in %s asks when to plant so that the beans get enough rain.",
			[]string{"Find the wet months from a climate graph.", "Choose a planting time and give your reason.", "Say what the farmer can do if the rain comes late."}, "Advice with a labelled climate graph", explainWeather},
		{"Keeping safe from floods in %s", "Heavy rain has flooded homes near a river in %s for two years in a row.",
			[]string{"Explain why the river floods.", "Draw a map that shows the places most at risk.", "Suggest two things the community can do."}, "A sketch map and a plan", explainWeather},
		{"Comparing the climate of %s and Kaabong", "Two schools, one in %s and one in Kaabong, exchange letters about their weather.",
			[]string{"Compare the rainfall and temperature of the two places.", "Explain one reason for the difference.", "Describe how people live with each climate."}, "A letter with a comparison table", explainWeather},
		{"A weather forecast for radio in %s", "A radio station in %s wants learners to read the forecast for a day.",
			[]string{"Look at the clouds, wind and temperature.", "Write a forecast for the next day.", "Compare it with what happened."}, "A script and a short comparison", explainWeather},
	}, questions: []choiceQuestion{
		{"What is the difference between weather and climate?", [4]string{"Weather is day to day; climate is the pattern over many years", "They are the same", "Climate changes every hour", "Weather is only rain"}, "Climate is the average weather over a long time."},
		{"Which instrument measures rainfall?", [4]string{"Rain gauge", "Thermometer", "Wind vane", "Barometer"}, "A rain gauge collects rain so its depth can be read."},
		{"What does a barometer measure?", [4]string{"Air pressure", "Wind speed", "Sunshine", "Humidity"}, "A barometer shows the pressure of the air."},
		{"Why is it cooler at the top of a mountain?", [4]string{"Temperature falls with height", "It is nearer the Sun", "There is more soil", "There is no wind"}, "Air is thinner and colder higher up."},
		{"In which units is rainfall usually recorded?", [4]string{"Millimetres", "Degrees", "Kilometres", "Grams"}, "The depth of rain is measured in millimetres."},
		{"What does an anemometer measure?", [4]string{"Wind speed", "Rainfall", "Temperature", "Cloud height"}, "Its cups turn faster in a stronger wind."},
		{"What causes convectional rain?", [4]string{"Warm air rises, cools and condenses", "Air sinks and dries", "The ground freezes", "The wind stops"}, "Heated ground warms the air, which rises and cools."},
		{"Why does Uganda have small changes in temperature through the year?", [4]string{"It lies near the Equator", "It is near the sea", "It has no mountains", "It has no rain"}, "Places near the Equator get strong sunshine all year."},
		{"On a climate graph, what do the bars usually show?", [4]string{"Rainfall", "Temperature", "Wind", "Population"}, "Bars show rainfall and a line shows temperature."},
		{"Where should a rain gauge stand?", [4]string{"In the open, away from trees and buildings", "Under a tree", "Inside a classroom", "Beside a wall"}, "Trees and buildings would keep some rain out."},
		{"What effect does a large lake have on places near it?", [4]string{"It brings moist air and more rain", "It makes them deserts", "It stops all wind", "It has no effect"}, "Water evaporates from the lake and falls as rain nearby."},
		{"Which cloud usually brings thunderstorms?", [4]string{"Cumulonimbus", "Cirrus", "Stratus", "Fog"}, "These tall, dark clouds bring heavy rain and thunder."},
	}},
}

// maxPlotSide keeps the generated plots a sensible size.
const maxPlotSide = 20

// quadraticQuestions are one exercise's questions on quadratic equations, their answers worked out here.
func quadraticQuestions(set int) []practiceQuestion {
	p, q := set%6+3, set/6+1 // the roots p and −q, with p the larger
	side, turn := (set+5)%maxPlotSide+1, set%7+2
	b, c := q-p, -p*q
	return []practiceQuestion{
		{kind: "calculation", prompt: fmt.Sprintf("Find the positive solution of %s = 0.", quadratic(b, c)), number: float64(p),
			explanation: fmt.Sprintf("It factorises to (x − %d)(x + %d) = 0, so x = %d or x = −%d.", p, q, p, q)},
		{kind: "multiple_choice", prompt: fmt.Sprintf("Factorise %s.", quadratic(p+q, p*q)), answer: set % 4,
			options:     placeAnswer([4]string{fmt.Sprintf("(x + %d)(x + %d)", p, q), fmt.Sprintf("(x − %d)(x − %d)", p, q), fmt.Sprintf("(x + %d)(x − %d)", p, q), fmt.Sprintf("(x + %d)(x + 1)", p*q+1)}, set%4),
			explanation: fmt.Sprintf("Two numbers that multiply to %d and add to %d are %d and %d.", p*q, p+q, p, q)},
		{kind: "calculation", prompt: fmt.Sprintf("Work out b² − 4ac for %s = 0.", quadratic(b, c)), number: float64(b*b - 4*c),
			explanation: fmt.Sprintf("Here a = 1, b = %d and c = %d.", b, c)},
		{kind: "calculation", prompt: fmt.Sprintf("A rectangle has a perimeter of %d m. What is its largest possible area?", 4*side), number: float64(side * side), unit: "m²",
			explanation: fmt.Sprintf("The area is largest for a square of side %d m.", side)},
		{kind: "calculation", prompt: fmt.Sprintf("For which value of x is y = %s least?", quadratic(-2*turn, turn*turn+1)), number: float64(turn),
			explanation: fmt.Sprintf("y = (x − %d)² + 1, which is least when x = %d.", turn, turn)},
	}
}

// quadratic writes x² + bx + c with its signs, leaving out a term that is nought.
func quadratic(b, c int) string {
	out := "x²"
	for _, t := range []struct {
		by   int
		of   string
		bare bool
	}{{b, "x", true}, {c, "", false}} {
		if t.by == 0 {
			continue
		}
		sign, size := "+", t.by
		if size < 0 {
			sign, size = "−", -size
		}
		number := fmt.Sprint(size)
		if t.bare && size == 1 {
			number = ""
		}
		out += " " + sign + " " + number + t.of
	}
	return out
}

// placeAnswer moves the first option, the answer, to the place at.
func placeAnswer(options [4]string, at int) []string {
	rest := options[1:]
	out := make([]string, 0, len(options))
	out = append(out, rest[:at]...)
	out = append(out, options[0])
	return append(out, rest[at:]...)
}
