// Package sample holds the School Network's sample schools (the six illustrative schools from the
// app's design data) as SQL, for local development and demos only. cmd/seed-network adds them to a
// local database and cmd/seed-design adds them to the design database; both refuse production.
package sample

import _ "embed"

// SQL adds or updates the sample schools, their profiles, exam centres and vacancies. It uses a
// temporary table dropped at commit, so run it inside one transaction. Running it again updates
// the schools in place.
//
//go:embed sample.sql
var SQL string
